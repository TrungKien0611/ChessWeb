import { randomInt } from 'crypto';
import { GameError } from './errors';
import { GameSession } from './GameSession';
import type { Color, Player, TimeControl } from './GameSession';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ I, O, 0, 1 cho dễ đọc
const CODE_LENGTH = 6;

class GameManager {
  private readonly games = new Map<number, GameSession>();
  private readonly codes = new Map<string, GameSession>();
  private lastId = 0; // bước lưu CSDL: thay bằng id của bảng games

  createRoom(creator: Player, opts: { timeControl: TimeControl; color: Color | 'random'; rated: boolean }): GameSession {
    this.assertFree(creator.userId);
    const creatorColor: Color = opts.color === 'random' ? (randomInt(2) === 0 ? 'white' : 'black') : opts.color;
    const session = new GameSession({
      gameId: ++this.lastId,
      code: this.newCode(),
      timeControl: opts.timeControl,
      rated: opts.rated,
      creator,
      creatorColor,
    });
    this.games.set(session.gameId, session);
    this.codes.set(session.code, session);
    return session;
  }

  joinRoom(code: string, player: Player): GameSession {
    const session = this.codes.get(code);
    if (!session) throw new GameError('NOT_FOUND', 'Không tìm thấy phòng');
    session.assertJoinable(player.userId);
    this.assertFree(player.userId);
    session.join(player);
    return session;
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
      if (s.status !== 'FINISHED' && s.colorOf(userId)) return s;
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

  private assertFree(userId: number): void {
    if (this.findActiveByUser(userId)) throw new GameError('ALREADY_IN_GAME', 'Bạn đang có một ván hoặc phòng khác');
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
      if (!this.codes.has(code)) return code;
    }
  }
}

export const gameManager = new GameManager();
