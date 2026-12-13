import { randomInt } from 'crypto';
import type { Server, Socket } from 'socket.io';
import { env } from '../config/env';
import { gameRoom, userRoom } from '../realtime/rooms';
import { GameError } from './errors';
import { gameManager } from './GameManager';
import { GameSession } from './GameSession';
import type { ChatMessage, Color, GameEnd, MoveOutcome, Player, Promotion, TimeControl } from './GameSession';
import { abortGame, abortWaitingGame, insertWaitingGame, loadActiveGames, markStarted, saveEnd, saveMove } from './persist';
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

  // ---- Chat ----

  private readonly chatTimes = new Map<number, number[]>(); // userId -> giờ các tin gần đây

  /** Gửi tin chat: chỉ người thuộc ván, tối đa CHAT_RATE_MAX tin mỗi CHAT_RATE_WINDOW_MS, nội dung đã làm sạch. */
  sendChat(userId: number, gameId: number, rawText: string): ChatMessage {
    const s = this.session(gameId);
    if (!s.colorOf(userId)) throw new GameError('NOT_YOUR_GAME', 'Bạn không thuộc ván này');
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
      const snap = s.snapshot();
      const hadOffer = s.drawOfferBy !== null;
      const out = s.playMove(userId, input, now);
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
      else this.arm(s);
      return out;
    });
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
        if (!white || !black || !timeControl) throw new Error('thiếu người chơi hoặc bộ thời gian không hợp lệ');
        const s = GameSession.resume({
          gameId: row.id,
          code: row.room_code ?? '------',
          timeControl,
          rated: row.is_rated,
          white: { userId: white.id, username: white.username, elo: white.elo },
          black: { userId: black.id, username: black.username, elo: black.elo },
          ucis: row.moves.map((m) => m.uci),
          time: { white: row.white_time_ms, black: row.black_time_ms },
          startedAt: row.started_at?.getTime() ?? null,
        });
        if (s.fen !== row.fen) throw new Error('thế cờ dựng lại không khớp CSDL');
        gameManager.register(s);
        for (const c of ['white', 'black'] as const) {
          this.offline.set(offlineKey(s.gameId, c), { since: Date.now(), timer: setTimeout(() => this.onAbandon(s, c), env.ABANDON_TIMEOUT_MS) });
        }
        this.arm(s);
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
