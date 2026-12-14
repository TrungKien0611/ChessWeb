import { randomInt } from 'crypto';
import { GameError } from './errors';
import type { GameSession } from './GameSession';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ I, O, 0, 1 cho dễ đọc
const CODE_LENGTH = 6;
const KEEP_FINISHED_MS = 5 * 60_000; // giữ ván đã xong trong bộ nhớ một lúc để trả lỗi rõ ràng cho nước đi muộn

/** Kho các ván trong bộ nhớ. Id ván do bảng games cấp (xem GameService), không tự đếm ở đây. */
class GameManager {
  private readonly games = new Map<number, GameSession>();
  private readonly codes = new Map<string, GameSession>();

  /** Thêm phòng mới tạo. Kiểm tra lại "mỗi người một ván" vì việc ghi CSDL trước đó là bất đồng bộ. */
  register(session: GameSession): void {
    this.assertFree(session.creatorId);
    this.games.set(session.gameId, session);
    if (session.code) this.codes.set(session.code, session); // ván đấu máy không có mã phòng
  }

  getById(gameId: number): GameSession | undefined {
    return this.games.get(gameId);
  }

  getByCode(code: string): GameSession | undefined {
    return this.codes.get(code);
  }

  /** Ván đang chờ hoặc đang chơi của một người (mỗi người tối đa một ván như vậy). */
  findActiveByUser(userId: number): GameSession | undefined {
    for (const s of this.games.values()) {
      if ((s.status === 'WAITING' || s.status === 'ACTIVE') && s.colorOf(userId)) return s;
    }
    return undefined;
  }

  /** Hủy phòng đang chờ do người này tạo (khi họ ngắt kết nối hẳn). */
  removeWaitingRoom(userId: number): GameSession | undefined {
    const s = this.findActiveByUser(userId);
    if (!s || s.status !== 'WAITING') return undefined;
    this.games.delete(s.gameId);
    this.codes.delete(s.code);
    return s;
  }

  /** Xóa ngay khỏi bộ nhớ (admin hủy ván). */
  remove(session: GameSession): void {
    this.games.delete(session.gameId);
    if (this.codes.get(session.code) === session) this.codes.delete(session.code);
  }

  /** Xóa ván đã kết thúc khỏi bộ nhớ sau một lúc. */
  scheduleCleanup(session: GameSession): void {
    setTimeout(() => {
      this.games.delete(session.gameId);
      if (this.codes.get(session.code) === session) this.codes.delete(session.code);
    }, KEEP_FINISHED_MS).unref();
  }

  assertFree(userId: number): void {
    if (this.findActiveByUser(userId)) throw new GameError('ALREADY_IN_GAME', 'Bạn đang có một ván hoặc phòng khác');
  }

  newCode(): string {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
      if (!this.codes.has(code)) return code;
    }
  }
}

export const gameManager = new GameManager();
