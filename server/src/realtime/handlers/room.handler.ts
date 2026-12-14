import type { Server, Socket } from 'socket.io';
import { GameError } from '../../game/errors';
import type { GameService } from '../../game/GameService';
import type { MatchQueue } from '../../game/MatchQueue';
import type { Player } from '../../game/GameSession';
import type { AuthUser } from '../../types/express';
import { ok } from '../events';
import { gameRoom, userRoom } from '../rooms';
import { handle } from './handle';

export function registerRoomHandlers(io: Server, socket: Socket, service: GameService, queue: MatchQueue) {
  const user = socket.data.user as AuthUser;
  const me = (): Player => ({ userId: user.id, username: user.username, elo: user.elo });

  handle(socket, 'room:create', async ({ timeControl, color, rated }) => {
    queue.assertNotQueued(user.id);
    const session = await service.createRoom(me(), { timeControl, color, rated });
    await io.in(userRoom(user.id)).socketsJoin(gameRoom(session.gameId));
    return ok({ gameId: session.gameId, code: session.code });
  });

  // Hủy phòng đang chờ do mình tạo (phòng chờ còn được giữ khi mất kết nối, nên không thể hủy bằng cách ngắt socket)
  handle(socket, 'room:cancel', async () => {
    const room = await service.cancelWaiting(user.id);
    if (!room) throw new GameError('NOT_FOUND', 'Bạn không có phòng đang chờ');
    return ok();
  });

  // Đấu máy: ván ACTIVE ngay, game:start do GameService phát cho người chơi
  handle(socket, 'pve:start', async ({ level, color, timeControl }) => {
    queue.assertNotQueued(user.id);
    const session = await service.startVsEngine(me(), { level, color, timeControl });
    return ok({ gameId: session.gameId });
  });

  // game:start do GameService phát cho cả hai người
  handle(socket, 'room:join', async ({ code }) => {
    queue.assertNotQueued(user.id);
    const session = await service.joinRoom(code, me());
    return ok({ gameId: session.gameId });
  });
}
