import { randomInt } from 'crypto';
import type { Server } from 'socket.io';
import { gameRoom, userRoom } from '../realtime/rooms';
import { GameError } from './errors';
import { gameManager } from './GameManager';
import { GameSession } from './GameSession';
import type { Color, GameEnd, MoveOutcome, Player, Promotion, TimeControl } from './GameSession';
import { abortWaitingGame, insertWaitingGame, markStarted, saveEnd, saveMove } from './persist';

const TIMER_RETRY_MS = 1000;

/**
 * Điều phối một ván: xử lý tuần tự theo gameId, hẹn giờ hết giờ, ghi CSDL và phát sự kiện.
 * GameSession chỉ giữ trạng thái; mọi thứ có tác dụng phụ nằm ở đây.
 * Quy tắc chung: đổi trạng thái trong bộ nhớ → ghi CSDL → (lỗi thì hoàn lại) → phát sự kiện.
 */
export class GameService {
  private readonly queues = new Map<number, Promise<void>>();
  private readonly timers = new Map<number, NodeJS.Timeout>();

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
        if (p) this.io.to(userRoom(p.userId)).emit('game:start', found.toState(color));
      }
      this.arm(found);
      return found;
    });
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
        await saveMove(s, out);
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

  // ---- Nội bộ ----

  /** Kết thúc ván bằng một thao tác đổi trạng thái (hết giờ, đầu hàng, hòa): ghi CSDL rồi phát game:over. */
  private async finishWith(s: GameSession, apply: (now: number) => GameEnd): Promise<void> {
    const snap = s.snapshot();
    apply(Date.now());
    try {
      await saveEnd(s);
    } catch (err) {
      s.restore(snap);
      throw err;
    }
    this.afterEnd(s);
  }

  private afterEnd(s: GameSession): void {
    this.clearTimer(s.gameId);
    const now = Date.now();
    const end = s.end!;
    this.io.to(gameRoom(s.gameId)).emit('game:over', {
      gameId: s.gameId,
      result: end.result,
      reason: end.reason,
      winner: end.winner,
      clocks: s.clocks(now),
      elo: null, // chưa tính Elo
      serverTime: now,
    });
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
