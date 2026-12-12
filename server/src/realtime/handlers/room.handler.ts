import type { Server, Socket } from 'socket.io';
import type { GameService } from '../../game/GameService';
import type { Player } from '../../game/GameSession';
import type { AuthUser } from '../../types/express';
import { ok } from '../events';
import { gameRoom, userRoom } from '../rooms';
import { handle } from './handle';

export function registerRoomHandlers(io: Server, socket: Socket, service: GameService) {
  const user = socket.data.user as AuthUser;
  const me = (): Player => ({ userId: user.id, username: user.username, elo: user.elo });

  handle(socket, 'room:create', async ({ timeControl, color, rated }) => {
    const session = await service.createRoom(me(), { timeControl, color, rated });
    await io.in(userRoom(user.id)).socketsJoin(gameRoom(session.gameId));
    return ok({ gameId: session.gameId, code: session.code });
  });

  // game:start do GameService phát cho cả hai người
  handle(socket, 'room:join', async ({ code }) => {
    const session = await service.joinRoom(code, me());
    return ok({ gameId: session.gameId });
  });
}
