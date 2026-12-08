import type { Server, Socket } from 'socket.io';
import { GameError } from '../../game/errors';
import { gameManager } from '../../game/GameManager';
import type { AuthUser } from '../../types/express';
import { ok } from '../events';
import { gameRoom } from '../rooms';
import { handle } from './handle';

export function registerGameHandlers(io: Server, socket: Socket) {
  const user = socket.data.user as AuthUser;

  handle(socket, 'game:move', ({ gameId, from, to, promotion }) => {
    const session = gameManager.getById(gameId);
    if (!session) throw new GameError('NOT_FOUND', 'Không tìm thấy ván');

    try {
      const { move, turn, isCheck, isGameOver, gameOverReason } = session.playMove(user.id, { from, to, promotion });
      io.to(gameRoom(gameId)).emit('game:move_ok', {
        gameId,
        ply: move.ply,
        san: move.san,
        uci: move.uci,
        fen: move.fen,
        turn,
        clocks: null, // chưa có đồng hồ
        isCheck,
        isGameOver,
        ...(gameOverReason && { gameOverReason }),
        serverTime: Date.now(),
      });
      return ok({ ply: move.ply });
    } catch (err) {
      // Chỉ gửi thế cờ cho người trong ván, không để người ngoài dò được ván của người khác
      if (err instanceof GameError && session.colorOf(user.id)) {
        socket.emit('game:move_rejected', { gameId, fen: session.fen, code: err.code, reason: err.message });
      }
      throw err;
    }
  });
}
