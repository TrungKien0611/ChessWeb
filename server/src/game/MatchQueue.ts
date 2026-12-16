import type { Server } from 'socket.io';
import { userRoom } from '../realtime/rooms';
import { GameError } from './errors';
import { gameManager } from './GameManager';
import type { GameService } from './GameService';
import type { Player, TimeControl } from './GameSession';

interface Entry {
  player: Player;
  timeControl: TimeControl;
  joinedAt: number;
}

/**
 * Hàng chờ ghép nhanh theo từng bộ thời gian. Có người thứ hai cùng bộ thời gian (khác tài khoản) là ghép ngay:
 * chọn người có Elo gần nhất, bằng nhau thì người vào trước. Vì ghép ngay nên mỗi bộ thời gian thường chỉ có tối đa một người chờ.
 * Toàn bộ chạy trên một luồng và không có `await` giữa lúc tìm và lúc lấy người ra khỏi hàng, nên hai lần vào cùng lúc không ghép trùng.
 */
export class MatchQueue {
  private entries: Entry[] = [];
  private readonly creating = new Set<number>(); // người vừa được ghép, ván đang được tạo

  constructor(
    private readonly io: Server,
    private readonly games: GameService,
  ) {}

  has(userId: number): boolean {
    return this.creating.has(userId) || this.entries.some((e) => e.player.userId === userId);
  }

  /** Đổi tên hiển thị của người đang chờ để lần ghép sau dùng tên mới. */
  rename(userId: number, username: string): void {
    for (const e of this.entries) if (e.player.userId === userId) e.player.username = username;
  }

  /** Người đang chờ ghép thì không được tạo/vào phòng riêng (và ngược lại). */
  assertNotQueued(userId: number): void {
    if (this.has(userId)) throw new GameError('ALREADY_IN_QUEUE', 'Bạn đang trong hàng chờ ghép nhanh');
  }

  /** Vào hàng chờ; nếu ghép được ngay thì tạo ván và phát game:start cho cả hai. Trả về true nếu đã ghép. */
  async join(player: Player, timeControl: TimeControl): Promise<boolean> {
    gameManager.assertFree(player.userId);
    this.assertNotQueued(player.userId);

    const candidates = this.entries.filter((e) => e.timeControl === timeControl && e.player.userId !== player.userId);
    candidates.sort((a, b) => Math.abs(a.player.elo - player.elo) - Math.abs(b.player.elo - player.elo) || a.joinedAt - b.joinedAt);
    const opponent = candidates[0];

    if (!opponent) {
      this.entries.push({ player, timeControl, joinedAt: Date.now() });
      this.io.to(userRoom(player.userId)).emit('queue:waiting', { timeControl, serverTime: Date.now() });
      return false;
    }

    this.entries = this.entries.filter((e) => e !== opponent);
    this.creating.add(player.userId).add(opponent.player.userId);
    try {
      await this.games.createMatch(opponent.player, player, timeControl); // phát game:start như phòng riêng
      return true;
    } catch (err) {
      this.io.to(userRoom(opponent.player.userId)).emit('queue:left', { timeControl, reason: 'error' });
      throw err;
    } finally {
      this.creating.delete(player.userId);
      this.creating.delete(opponent.player.userId);
    }
  }

  /** Rời hàng chờ (người dùng bấm hủy hoặc mất hết socket). Trả về true nếu đang ở trong hàng chờ. */
  leave(userId: number, reason: 'left' | 'offline' = 'left'): boolean {
    const entry = this.entries.find((e) => e.player.userId === userId);
    if (!entry) return false;
    this.entries = this.entries.filter((e) => e !== entry);
    this.io.to(userRoom(userId)).emit('queue:left', { timeControl: entry.timeControl, reason }); // cho cả các tab khác của người này
    return true;
  }
}
