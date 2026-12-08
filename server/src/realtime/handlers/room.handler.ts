import type { Server, Socket } from 'socket.io';
import { gameManager } from '../../game/GameManager';
import type { Player } from '../../game/GameSession';
import type { AuthUser } from '../../types/express';
import { ok } from '../events';
import { gameRoom, userRoom } from '../rooms';
import { handle } from './handle';

export function registerRoomHandlers(io: Server, socket: Socket) {
  const user = socket.data.user as AuthUser;
  const me = (): Player => ({ userId: user.id, username: user.username, elo: user.elo });

  handle(socket, 'room:create', async ({ timeControl, color, rated }) => {
    const session = gameManager.createRoom(me(), { timeControl, color, rated });
    await io.in(userRoom(user.id)).socketsJoin(gameRoom(session.gameId));
    return ok({ gameId: session.gameId, code: session.code });
  });

  handle(socket, 'room:join', async ({ code }) => {
    const session = gameManager.joinRoom(code, me());
    await io.in(userRoom(user.id)).socketsJoin(gameRoom(session.gameId));
    for (const color of ['white', 'black'] as const) {
      const player = session.players[color];
      if (player) io.to(userRoom(player.userId)).emit('game:start', session.toState(color));
    }
    return ok({ gameId: session.gameId });
  });
}
