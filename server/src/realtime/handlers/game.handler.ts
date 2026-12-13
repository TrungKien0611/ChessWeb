import type { Socket } from 'socket.io';
import { GameError } from '../../game/errors';
import { gameManager } from '../../game/GameManager';
import type { GameService } from '../../game/GameService';
import type { AuthUser } from '../../types/express';
import { ok } from '../events';
import { handle } from './handle';

export function registerGameHandlers(socket: Socket, service: GameService) {
  const user = socket.data.user as AuthUser;

  handle(socket, 'game:move', async ({ gameId, from, to, promotion }) => {
    try {
      const { move } = await service.move(user.id, gameId, { from, to, promotion });
      return ok({ ply: move.ply }); // game:move_ok do GameService phát cho cả phòng
    } catch (err) {
      // Chỉ gửi thế cờ cho người trong ván, không để người ngoài dò được ván của người khác
      const session = gameManager.getById(gameId);
      if (err instanceof GameError && session?.colorOf(user.id)) {
        socket.emit('game:move_rejected', { gameId, fen: session.fen, code: err.code, reason: err.message });
      }
      throw err;
    }
  });

  // chat:message do GameService phát cho cả hai người trong ván
  handle(socket, 'chat:send', async ({ gameId, text }) => {
    const msg = service.sendChat(user.id, gameId, text);
    return ok({ at: msg.at });
  });

  handle(socket, 'game:rejoin', async ({ gameId }) => {
    const state = await service.rejoin(socket, user.id, gameId);
    return ok(state); // đồng thời server gửi game:state qua sự kiện
  });
  handle(socket, 'game:resign', async ({ gameId }) => {
    await service.resign(user.id, gameId);
    return ok();
  });
  handle(socket, 'game:offer_draw', async ({ gameId }) => {
    await service.offerDraw(user.id, gameId);
    return ok();
  });
  handle(socket, 'game:accept_draw', async ({ gameId }) => {
    await service.acceptDraw(user.id, gameId);
    return ok();
  });
  handle(socket, 'game:decline_draw', async ({ gameId }) => {
    await service.declineDraw(user.id, gameId);
    return ok();
  });
}
