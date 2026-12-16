import { randomInt } from 'crypto';
import type { Server, Socket } from 'socket.io';
import { env } from '../config/env';
import { gameRoom, userRoom } from '../realtime/rooms';
import { stockfish, EngineError } from '../engine/stockfish';
import { BOT_DELAY_MS, ENGINE_LEVELS, levelFromDb } from './engineLevels';
import type { EngineLevel } from './engineLevels';
import { GameError } from './errors';
import { gameManager } from './GameManager';
import { GameSession } from './GameSession';
import type { ChatMessage, Color, GameEnd, MoveOutcome, Player, Promotion, TimeControl } from './GameSession';
import { autoAnalyze } from '../analysis/queue';
import { abortGame, abortWaitingGame, insertEngineGame, insertWaitingGame, loadActiveGames, markStarted, saveEnd, saveMove } from './persist';
import { TIME_CONTROL_KEYS } from './timeControls';

const TIMER_RETRY_MS = 1000;
const CHAT_RATE_MAX = 5; // tối đa 5 tin
const CHAT_RATE_WINDOW_MS = 10_000; // trong 10 giây, mỗi người
const CHAT_MAX_CHARS = 200;
/** Xuống dòng/tab thành dấu cách, bỏ ký tự điều khiển và ký tự định hướng/vô hình, rồi cắt khoảng trắng đầu cuối. */
const cleanChatText = (t: string): string =>
  t
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .trim();
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const offlineKey = (gameId: number, color: Color) => `${gameId}:${color}`;

/**
 * Điều phối một ván: xử lý tuần tự theo gameId, hẹn giờ hết giờ, ghi CSDL và phát sự kiện.
 * GameSession chỉ giữ trạng thái; mọi thứ có tác dụng phụ nằm ở đây.
 * Quy tắc chung: đổi trạng thái trong bộ nhớ → ghi CSDL → (lỗi thì hoàn lại) → phát sự kiện.
 */
export class GameService {
  private readonly queues = new Map<number, Promise<void>>();
  private readonly timers = new Map<number, NodeJS.Timeout>();
  // Người chơi đang offline (mất hết socket) trong ván ACTIVE: thời điểm mất kết nối và hẹn giờ xử thua do bỏ ván
  private readonly offline = new Map<string, { since: number; timer: NodeJS.Timeout }>();
  // Chủ phòng WAITING mất kết nối: hẹn giờ hủy phòng
  private readonly waitTimers = new Map<number, NodeJS.Timeout>();

  constructor(private readonly io: Server) {}

  /** Chạy các thao tác của cùng một ván lần lượt, để nước đi và hết giờ không đè lên nhau. */
  private run<T>(gameId: number, task: () => Promise<T>): Promise<T> {
    const result = (this.queues.get(gameId) ?? Promise.resolve()).then(task);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(gameId, tail);
    void tail.then(() => this.queues.get(gameId) === tail && this.queues.delete(gameId));
    return result;
  }

  private session(gameId: number): GameSession {
    const s = gameManager.getById(gameId);
    if (!s) throw new GameError('NOT_FOUND', 'Không tìm thấy ván');
    return s;
  }

  // ---- Phòng ----

  async createRoom(creator: Player, opts: { timeControl: TimeControl; color: Color | 'random'; rated: boolean }): Promise<GameSession> {
    gameManager.assertFree(creator.userId);
    const creatorColor: Color = opts.color === 'random' ? (randomInt(2) === 0 ? 'white' : 'black') : opts.color;
    const code = gameManager.newCode();
    const { id } = await insertWaitingGame({ code, timeControl: opts.timeControl, rated: opts.rated, creatorId: creator.userId, creatorColor });
    const session = new GameSession({ gameId: id, code, timeControl: opts.timeControl, rated: opts.rated, creator, creatorColor });
    try {
      gameManager.register(session);
    } catch (err) {
      await abortWaitingGame(id);
      throw err;
    }
    return session;
  }

  /** Vào phòng bằng mã: ván bắt đầu, đồng hồ chạy, gửi game:start cho cả hai. */
  async joinRoom(code: string, player: Player): Promise<GameSession> {
    const found = gameManager.getByCode(code);
    if (!found) throw new GameError('NOT_FOUND', 'Không tìm thấy phòng');
    return this.run(found.gameId, async () => {
      found.assertJoinable(player.userId);
      gameManager.assertFree(player.userId);
      const snap = found.snapshot();
      found.join(player);
      try {
        await markStarted(found);
      } catch (err) {
        found.restore(snap);
        throw err;
      }
      await this.io.in(userRoom(player.userId)).socketsJoin(gameRoom(found.gameId));
      for (const color of ['white', 'black'] as const) {
        const p = found.players[color];
        if (p) this.io.to(userRoom(p.userId)).emit('game:start', this.stateFor(found, color));
      }
      this.arm(found);
      return found;
    });
  }

  /** Ghép nhanh: tạo ván (rated, màu ngẫu nhiên) bằng đúng đường đi của phòng riêng rồi cho người thứ hai vào. */
  async createMatch(a: Player, b: Player, timeControl: TimeControl): Promise<GameSession> {
    const room = await this.createRoom(a, { timeControl, color: 'random', rated: true });
    await this.io.in(userRoom(a.userId)).socketsJoin(gameRoom(room.gameId));
    try {
      return await this.joinRoom(room.code, b); // phát game:start cho cả hai
    } catch (err) {
      await this.cancelWaiting(a.userId);
      throw err;
    }
  }

  // ---- Đấu máy ----

  private readonly botBusy = new Set<number>(); // ván đang có một lượt nghĩ của máy

  /** pve:start: ván người với máy, ACTIVE ngay (không phòng chờ), phát game:start cho người chơi. */
  async startVsEngine(player: Player, opts: { level: EngineLevel; color: Color | 'random'; timeControl: TimeControl }): Promise<GameSession> {
    gameManager.assertFree(player.userId);
    try {
      await stockfish.init(); // báo lỗi sớm nếu chưa cấu hình hoặc không chạy được Stockfish
    } catch (err) {
      console.error('[pve] Stockfish không sẵn sàng:', err);
      throw new GameError('ENGINE_UNAVAILABLE', 'Máy chưa sẵn sàng, hãy thử lại sau');
    }
    const humanColor: Color = opts.color === 'random' ? (randomInt(2) === 0 ? 'white' : 'black') : opts.color;
    const { id } = await insertEngineGame({ timeControl: opts.timeControl, level: opts.level, humanId: player.userId, humanColor });
    const s = GameSession.vsEngine({ gameId: id, timeControl: opts.timeControl, human: player, humanColor, level: opts.level });
    try {
      gameManager.register(s);
    } catch (err) {
      await abortGame(id);
      throw err;
    }
    await this.io.in(userRoom(player.userId)).socketsJoin(gameRoom(id));
    this.io.to(userRoom(player.userId)).emit('game:start', this.stateFor(s, humanColor));
    this.arm(s);
    this.scheduleBot(s); // người cầm đen thì máy đi ngay
    return s;
  }

  /** Nếu đang đến lượt máy và chưa có lượt nghĩ nào thì bắt đầu một lượt. Gọi nhiều lần không sao. */
  private scheduleBot(s: GameSession): void {
    if (!s.bot || s.status !== 'ACTIVE' || s.turnColor !== s.bot.color || this.botBusy.has(s.gameId)) return;
    this.botBusy.add(s.gameId);
    this.botTurn(s)
      .catch((err) => console.error(`[game ${s.gameId}] lỗi không mong đợi ở lượt của máy:`, err))
      .finally(() => this.botBusy.delete(s.gameId));
  }

  /** Nghĩ (tối đa movetime của mức độ) + độ trễ ngẫu nhiên, rồi đi nước đó qua hàng đợi của ván. Lỗi engine: thử lại 1 lần, vẫn lỗi thì hủy ván. */
  private async botTurn(s: GameSession): Promise<void> {
    const bot = s.bot!;
    const cfg = ENGINE_LEVELS[bot.level];
    const plyBefore = s.moves.length;
    const fen = s.fen;
    // Không nghĩ quá 1/4 thời gian còn lại của máy, để máy không bao giờ hết giờ vì suy nghĩ
    const movetimeMs = Math.max(50, Math.min(cfg.movetimeMs, Math.floor(s.remaining(bot.color, Date.now()) / 4)));
    const delayMs = Math.min(randomInt(BOT_DELAY_MS[0], BOT_DELAY_MS[1] + 1), Math.floor(s.remaining(bot.color, Date.now()) / 4));
    let uci: string | null = null;
    let failure: unknown;
    for (let attempt = 0; attempt < 2 && !uci; attempt++) {
      try {
        const [res] = await Promise.all([stockfish.bestMove(fen, { movetimeMs, skillLevel: randomInt(cfg.skill[0], cfg.skill[1] + 1) }), sleep(attempt === 0 ? delayMs : 0)]);
        uci = res.bestmove;
        if (!uci) failure = new EngineError('BAD_INPUT', 'Stockfish không trả về nước đi');
      } catch (err) {
        failure = err;
        console.error(`[game ${s.gameId}] Stockfish lỗi (lần ${attempt + 1}/2):`, err instanceof Error ? err.message : err);
      }
    }
    try {
      await this.run(s.gameId, async () => {
        if (s.status !== 'ACTIVE' || s.turnColor !== bot.color || s.moves.length !== plyBefore) return; // ván đã đổi trong lúc máy nghĩ (đầu hàng, hết giờ...)
        if (!uci) return this.abortEngineGame(s, failure);
        if (s.isFlagged(Date.now())) return this.finishWith(s, (t) => s.timeout(t));
        const move = { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as Promotion | undefined };
        try {
          await this.commit(s, (t) => s.playBotMove(move, t), Date.now());
        } catch (err) {
          if (err instanceof GameError && err.code === 'ILLEGAL_MOVE') return this.abortEngineGame(s, err); // engine trả nước không hợp lệ
          throw err;
        }
      });
    } catch (err) {
      console.error(`[game ${s.gameId}] không ghi được nước của máy, thử lại sau:`, err);
      setTimeout(() => this.scheduleBot(s), TIMER_RETRY_MS);
    }
  }

  /** Engine hỏng: hủy ván (ABORTED, không kết quả, không đổi Elo/thắng/thua) và báo client. */
  private async abortEngineGame(s: GameSession, cause: unknown): Promise<void> {
    console.error(`[game ${s.gameId}] hủy ván đấu máy vì lỗi engine:`, cause instanceof Error ? cause.message : cause);
    await abortGame(s.gameId);
    s.abort();
    this.clearTimer(s.gameId);
    for (const c of ['white', 'black'] as const) this.clearOffline(s.gameId, c);
    this.io.to(gameRoom(s.gameId)).emit('game:aborted', { gameId: s.gameId, code: 'ENGINE_ERROR', message: 'Stockfish gặp lỗi nên ván đã bị hủy. Ván này không ảnh hưởng thắng/thua.', serverTime: Date.now() });
    gameManager.scheduleCleanup(s);
  }

  // ---- Quản trị ----

  /** Khóa tài khoản: bỏ ván đang chơi (đối thủ thắng, lý do 'abandoned') hoặc hủy phòng đang chờ. */
  async forfeitForAdmin(userId: number): Promise<void> {
    const s = gameManager.findActiveByUser(userId);
    if (!s) return;
    if (s.status === 'WAITING') {
      await this.cancelWaiting(userId);
      return;
    }
    const color = s.colorOf(userId)!;
    await this.run(s.gameId, async () => {
      if (s.status !== 'ACTIVE') return;
      await this.finishWith(s, (now) => s.abandon(color, now));
    });
  }

  /**
   * Admin hủy ván ACTIVE/WAITING: dừng đồng hồ, không đổi Elo, phát game:over reason 'cancelled', xóa khỏi bộ nhớ.
   * Trả về false nếu ván không có trong bộ nhớ (chỉ cần hủy trong CSDL).
   */
  async cancelByAdmin(gameId: number): Promise<boolean> {
    const s = gameManager.getById(gameId);
    if (!s || (s.status !== 'ACTIVE' && s.status !== 'WAITING')) return false;
    await this.run(gameId, async () => {
      if (s.status !== 'ACTIVE' && s.status !== 'WAITING') return;
      await abortGame(gameId);
      s.abort();
      this.clearTimer(gameId);
      for (const c of ['white', 'black'] as const) this.clearOffline(gameId, c);
      this.clearWaitTimer(s.creatorId);
      const payload = { gameId, result: null, reason: 'cancelled', winner: null, clocks: s.clocks(Date.now()), elo: null, serverTime: Date.now() };
      this.io.to(gameRoom(gameId)).emit('game:over', payload);
      this.io.to(userRoom(s.creatorId)).emit('game:over', payload); // phòng chờ: chủ phòng có thể chưa ở trong room của ván
      gameManager.remove(s);
    });
    return true;
  }

  // ---- Chat ----

  private readonly chatTimes = new Map<number, number[]>(); // userId -> giờ các tin gần đây

  /** Gửi tin chat: chỉ người thuộc ván, tối đa CHAT_RATE_MAX tin mỗi CHAT_RATE_WINDOW_MS, nội dung đã làm sạch. */
  sendChat(userId: number, gameId: number, rawText: string): ChatMessage {
    const s = this.session(gameId);
    if (!s.colorOf(userId)) throw new GameError('NOT_YOUR_GAME', 'Bạn không thuộc ván này');
    if (s.bot) throw new GameError('CHAT_DISABLED', 'Không thể trò chuyện trong ván đấu máy');
    if (s.status === 'WAITING') throw new GameError('GAME_NOT_ACTIVE', 'Ván chưa bắt đầu');

    const now = Date.now();
    const recent = (this.chatTimes.get(userId) ?? []).filter((t) => now - t < CHAT_RATE_WINDOW_MS);
    if (recent.length >= CHAT_RATE_MAX) {
      this.chatTimes.set(userId, recent);
      throw new GameError('RATE_LIMITED', 'Bạn gửi tin quá nhanh, hãy chờ một chút');
    }
    recent.push(now);
    this.chatTimes.set(userId, recent);

    const text = cleanChatText(rawText);
    if (!text) throw new GameError('VALIDATION_ERROR', 'Tin nhắn trống');
    if ([...text].length > CHAT_MAX_CHARS) throw new GameError('VALIDATION_ERROR', `Tin nhắn tối đa ${CHAT_MAX_CHARS} ký tự`);
    const msg = s.addChat(userId, text, now);
    this.io.to(gameRoom(gameId)).emit('chat:message', msg);
    return msg;
  }

  /** Người tạo ngắt kết nối hẳn khi phòng còn đang chờ. */
  async cancelWaiting(userId: number): Promise<GameSession | undefined> {
    const room = gameManager.removeWaitingRoom(userId);
    if (room) await this.run(room.gameId, () => abortWaitingGame(room.gameId));
    return room;
  }

  // ---- Nước đi và kết thúc ván ----

  move(userId: number, gameId: number, input: { from: string; to: string; promotion?: Promotion }): Promise<MoveOutcome> {
    const s = this.session(gameId);
    return this.run(gameId, async () => {
      const now = Date.now();
      // Nước đến sau khi đã hết giờ (hẹn giờ chưa kịp chạy) thì xử thua trước, rồi từ chối nước đi
      if (s.colorOf(userId) && s.isFlagged(now)) {
        await this.finishWith(s, (t) => s.timeout(t));
        throw new GameError('GAME_NOT_ACTIVE', 'Bạn đã hết giờ, ván đã kết thúc');
      }
      return this.commit(s, (t) => s.playMove(userId, input, t), now);
    });
  }

  /** Áp một nước đi (của người hoặc của máy), ghi CSDL rồi phát game:move_ok; kết thúc ván hoặc đặt hẹn giờ/lượt máy kế tiếp. */
  private async commit(s: GameSession, play: (now: number) => MoveOutcome, now: number): Promise<MoveOutcome> {
    const gameId = s.gameId;
    const snap = s.snapshot();
    const hadOffer = s.drawOfferBy !== null;
    const out = play(now);
    try {
      s.eloChange = await saveMove(s, out);
    } catch (err) {
      s.restore(snap);
      throw err;
    }
    this.io.to(gameRoom(gameId)).emit('game:move_ok', {
      gameId,
      ply: out.move.ply,
      san: out.move.san,
      uci: out.move.uci,
      fen: out.move.fen,
      turn: out.turn,
      clocks: out.clocks,
      isCheck: out.isCheck,
      isGameOver: out.isGameOver,
      ...(out.gameOverReason && { gameOverReason: out.gameOverReason }),
      serverTime: now,
    });
    if (hadOffer) this.io.to(gameRoom(gameId)).emit('game:draw_cancelled', { gameId });
    if (out.end) this.afterEnd(s);
    else {
      this.arm(s);
      this.scheduleBot(s);
    }
    return out;
  }

  resign(userId: number, gameId: number): Promise<void> {
    const s = this.session(gameId);
    return this.run(gameId, () => this.finishWith(s, (now) => s.resign(userId, now)));
  }

  offerDraw(userId: number, gameId: number): Promise<void> {
    const s = this.session(gameId);
    return this.run(gameId, async () => {
      const by = s.offerDraw(userId);
      this.io.to(gameRoom(gameId)).emit('game:draw_offered', { gameId, by });
      if (s.bot) this.io.to(gameRoom(gameId)).emit('game:draw_declined', { gameId, by: s.botDeclineDraw() }); // máy luôn từ chối
    });
  }

  acceptDraw(userId: number, gameId: number): Promise<void> {
    const s = this.session(gameId);
    return this.run(gameId, () => this.finishWith(s, (now) => s.acceptDraw(userId, now)));
  }

  declineDraw(userId: number, gameId: number): Promise<void> {
    const s = this.session(gameId);
    return this.run(gameId, async () => {
      const by = s.declineDraw(userId);
      this.io.to(gameRoom(gameId)).emit('game:draw_declined', { gameId, by });
    });
  }

  // ---- Vào lại ván và hiện diện (online/offline) ----

  /** GameState theo góc nhìn của `color`, thêm trạng thái online của đối thủ. Dùng cho game:start và game:state. */
  stateFor(s: GameSession, color: Color) {
    const now = Date.now();
    const rec = this.offline.get(offlineKey(s.gameId, other(color)));
    return {
      ...s.toState(color, now),
      opponentOnline: !rec,
      abandonTimeoutMs: env.ABANDON_TIMEOUT_MS,
      opponentGraceMsLeft: rec ? Math.max(0, env.ABANDON_TIMEOUT_MS - (now - rec.since)) : null,
    };
  }

  /**
   * Người dùng đổi tên: cập nhật tên trên các socket đang mở (để ván/phòng tạo sau dùng tên mới) và trong ván/phòng đang mở,
   * rồi gửi lại game:state cho hai người chơi để giao diện của cả hai hiện tên mới ngay.
   */
  async renameUser(userId: number, username: string): Promise<void> {
    for (const socket of await this.io.in(userRoom(userId)).fetchSockets()) {
      const user = socket.data.user as { username: string } | undefined;
      if (user) user.username = username; // sửa trực tiếp đối tượng mà các handler đang giữ
    }
    const s = gameManager.findActiveByUser(userId);
    if (!s) return;
    s.renamePlayer(userId, username);
    for (const color of ['white', 'black'] as const) {
      const p = s.players[color];
      if (p) this.io.to(userRoom(p.userId)).emit('game:state', this.stateFor(s, color));
    }
  }

  /** Socket mới kết nối: nếu người này đang có ván/phòng thì cho vào room của ván và gửi game:state. */
  onConnect(socket: Socket, userId: number): Promise<void> {
    const s = gameManager.findActiveByUser(userId);
    if (!s) return Promise.resolve();
    return this.run(s.gameId, async () => {
      this.enter(socket, s, userId);
    });
  }

  /** Người này đã mất hết socket: giữ phòng chờ một lúc, hoặc đếm giờ bỏ ván nếu đang chơi. */
  async onOffline(userId: number): Promise<void> {
    const s = gameManager.findActiveByUser(userId);
    if (!s) return;
    const color = s.colorOf(userId)!;
    if (s.status === 'WAITING') {
      this.clearWaitTimer(userId);
      const timer = setTimeout(() => {
        this.waitTimers.delete(userId);
        void this.cancelIfAbsent(userId);
      }, env.WAITING_GRACE_MS);
      this.waitTimers.set(userId, timer);
      return;
    }
    await this.run(s.gameId, async () => {
      if (s.status !== 'ACTIVE') return;
      const key = offlineKey(s.gameId, color);
      if (this.offline.has(key)) return;
      const timer = setTimeout(() => this.onAbandon(s, color), env.ABANDON_TIMEOUT_MS);
      this.offline.set(key, { since: Date.now(), timer });
      this.emitPresence(s, color, false);
    });
  }

  /** game:rejoin: người thuộc ván vào lại room và nhận game:state (ván đã xong thì nhận thêm game:over). Không có gameId thì dùng ván hiện tại của họ. */
  rejoin(socket: Socket, userId: number, gameId?: number) {
    const s = gameId === undefined ? gameManager.findActiveByUser(userId) : gameManager.getById(gameId);
    if (!s) throw new GameError('NOT_FOUND', 'Không tìm thấy ván');
    if (!s.colorOf(userId)) throw new GameError('NOT_YOUR_GAME', 'Bạn không thuộc ván này');
    if (s.status === 'ABORTED') throw new GameError('NOT_FOUND', 'Ván đã bị hủy');
    return this.run(s.gameId, async () => this.enter(socket, s, userId));
  }

  /** Khởi động lại server: nạp các ván ACTIVE từ CSDL. Chưa ai kết nối nên cả hai bên bắt đầu ở trạng thái offline. */
  async restoreActive(): Promise<number> {
    let count = 0;
    for (const row of await loadActiveGames()) {
      try {
        const white = row.users_games_white_idTousers;
        const black = row.users_games_black_idTousers;
        const key = `${row.base_time_ms / 60_000}+${row.increment_ms / 1000}`;
        const timeControl = TIME_CONTROL_KEYS.find((k) => k === key);
        const vsEngine = row.mode === 'PVE' && !!row.engine_level;
        if (!timeControl || (vsEngine ? !white === !black : !white || !black)) throw new Error('thiếu người chơi hoặc bộ thời gian không hợp lệ');
        const s = GameSession.resume({
          gameId: row.id,
          code: row.room_code ?? '------',
          timeControl,
          rated: row.is_rated,
          white: white && { userId: white.id, username: white.username, elo: white.elo },
          black: black && { userId: black.id, username: black.username, elo: black.elo },
          ...(vsEngine && { bot: { color: white ? ('black' as const) : ('white' as const), level: levelFromDb(row.engine_level!) } }),
          ucis: row.moves.map((m) => m.uci),
          time: { white: row.white_time_ms, black: row.black_time_ms },
          startedAt: row.started_at?.getTime() ?? null,
        });
        if (s.fen !== row.fen) throw new Error('thế cờ dựng lại không khớp CSDL');
        gameManager.register(s);
        for (const c of ['white', 'black'] as const) {
          if (s.bot?.color === c) continue; // máy luôn online
          this.offline.set(offlineKey(s.gameId, c), { since: Date.now(), timer: setTimeout(() => this.onAbandon(s, c), env.ABANDON_TIMEOUT_MS) });
        }
        this.arm(s);
        this.scheduleBot(s); // đang đến lượt máy thì máy đi tiếp
        count++;
      } catch (err) {
        console.error(`[game ${row.id}] không khôi phục được, đóng ván:`, err);
        await abortGame(row.id);
      }
    }
    return count;
  }

  /** Cho socket vào room, ghi nhận người này online và gửi trạng thái hiện tại. Chạy trong hàng đợi của ván. */
  private enter(socket: Socket, s: GameSession, userId: number) {
    const color = s.colorOf(userId)!;
    void socket.join(gameRoom(s.gameId));
    this.clearWaitTimer(userId);
    if (this.offline.has(offlineKey(s.gameId, color))) {
      this.clearOffline(s.gameId, color);
      this.emitPresence(s, color, true);
    }
    const state = this.stateFor(s, color);
    socket.emit('game:state', state);
    if (s.status === 'FINISHED') socket.emit('game:over', this.overPayload(s));
    this.scheduleBot(s); // đang đến lượt máy mà chưa có lượt nghĩ nào thì cho máy đi tiếp
    return state;
  }

  private emitPresence(s: GameSession, who: Color, online: boolean): void {
    const opp = s.players[other(who)];
    if (!opp) return;
    this.io.to(userRoom(opp.userId)).emit('opponent:presence', {
      gameId: s.gameId,
      online,
      ...(!online && { graceMs: env.ABANDON_TIMEOUT_MS }),
      serverTime: Date.now(),
    });
  }

  private clearOffline(gameId: number, color: Color): void {
    const key = offlineKey(gameId, color);
    const rec = this.offline.get(key);
    if (rec) clearTimeout(rec.timer);
    this.offline.delete(key);
  }

  private clearWaitTimer(userId: number): void {
    const t = this.waitTimers.get(userId);
    if (t) clearTimeout(t);
    this.waitTimers.delete(userId);
  }

  private async cancelIfAbsent(userId: number): Promise<void> {
    try {
      if ((await this.io.in(userRoom(userId)).fetchSockets()).length > 0) return;
      const room = await this.cancelWaiting(userId);
      if (room) console.log(`[game] hủy phòng ${room.code} vì chủ phòng mất kết nối quá ${env.WAITING_GRACE_MS} ms`);
    } catch (err) {
      console.error('[game] lỗi khi hủy phòng chờ:', err);
    }
  }

  /** Một bên offline liên tục quá hạn: xử thua do bỏ ván. */
  private onAbandon(s: GameSession, color: Color): void {
    this.run(s.gameId, async () => {
      if (s.status !== 'ACTIVE' || !this.offline.has(offlineKey(s.gameId, color))) return; // đã quay lại hoặc ván đã xong
      await this.finishWith(s, (now) => s.abandon(color, now));
    }).catch((err) => {
      console.error(`[game ${s.gameId}] lỗi khi xử thua do bỏ ván, thử lại sau`, err);
      const rec = this.offline.get(offlineKey(s.gameId, color));
      if (rec) rec.timer = setTimeout(() => this.onAbandon(s, color), TIMER_RETRY_MS);
    });
  }

  // ---- Nội bộ ----

  /** Kết thúc ván bằng một thao tác đổi trạng thái (hết giờ, đầu hàng, hòa): ghi CSDL rồi phát game:over. */
  private async finishWith(s: GameSession, apply: (now: number) => GameEnd): Promise<void> {
    const snap = s.snapshot();
    apply(Date.now());
    try {
      s.eloChange = await saveEnd(s);
    } catch (err) {
      s.restore(snap);
      throw err;
    }
    this.afterEnd(s);
  }

  /** Socket của hai người giữ Elo lúc đăng nhập; cập nhật để ván sau (ghép nhanh, tạo phòng) dùng Elo mới. */
  private syncSocketElo(s: GameSession): void {
    const e = s.eloChange;
    if (!e) return;
    for (const c of ['white', 'black'] as const) {
      const p = s.players[c];
      if (!p) continue;
      p.elo = e[c].after;
      void this.io
        .in(userRoom(p.userId))
        .fetchSockets()
        .then((list) => list.forEach((rs) => rs.data.user && (rs.data.user.elo = e[c].after)))
        .catch(() => {});
    }
  }

  private overPayload(s: GameSession) {
    const now = Date.now();
    const end = s.end!;
    return { gameId: s.gameId, result: end.result, reason: end.reason, winner: end.winner, clocks: s.clocks(now), elo: s.eloChange, serverTime: now };
  }

  private afterEnd(s: GameSession): void {
    this.clearTimer(s.gameId);
    for (const c of ['white', 'black'] as const) this.clearOffline(s.gameId, c);
    this.syncSocketElo(s);
    this.io.to(gameRoom(s.gameId)).emit('game:over', this.overPayload(s));
    if (!s.bot) void autoAnalyze(s.gameId); // chỉ ván người với người; ván máy phân tích khi người chơi yêu cầu
    gameManager.scheduleCleanup(s);
  }

  /** Đặt lại hẹn giờ theo thời gian còn lại của bên đang đi. */
  private arm(s: GameSession, delayMs?: number): void {
    this.clearTimer(s.gameId);
    if (s.status !== 'ACTIVE') return;
    const delay = delayMs ?? s.remaining(s.turnColor, Date.now());
    this.timers.set(s.gameId, setTimeout(() => this.onTimer(s), delay));
  }

  private clearTimer(gameId: number): void {
    const t = this.timers.get(gameId);
    if (t) clearTimeout(t);
    this.timers.delete(gameId);
  }

  private onTimer(s: GameSession): void {
    this.timers.delete(s.gameId);
    this.run(s.gameId, async () => {
      if (s.status !== 'ACTIVE') return;
      if (!s.isFlagged(Date.now())) return this.arm(s); // hẹn giờ nổ sớm vài mili-giây
      await this.finishWith(s, (now) => s.timeout(now));
    }).catch((err) => {
      console.error(`[game ${s.gameId}] lỗi khi xử lý hết giờ, thử lại sau`, err);
      this.arm(s, TIMER_RETRY_MS);
    });
  }
}
