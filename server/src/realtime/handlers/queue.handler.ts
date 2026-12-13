import type { Socket } from 'socket.io';
import type { MatchQueue } from '../../game/MatchQueue';
import type { Player } from '../../game/GameSession';
import type { AuthUser } from '../../types/express';
import { ok } from '../events';
import { handle } from './handle';

export function registerQueueHandlers(socket: Socket, queue: MatchQueue) {
  const user = socket.data.user as AuthUser;
  const me = (): Player => ({ userId: user.id, username: user.username, elo: user.elo });

  // Chưa có đối thủ: server phát queue:waiting. Ghép được: cả hai nhận game:start (như phòng riêng)
  handle(socket, 'queue:join', async ({ timeControl }) => ok({ timeControl, matched: await queue.join(me(), timeControl) }));

  handle(socket, 'queue:leave', async () => ok({ left: queue.leave(user.id) }));
}
