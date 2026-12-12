import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { gameManager } from '../game/GameManager';
import { GameService } from '../game/GameService';
import type { AuthUser } from '../types/express';
import { AppError } from '../utils/AppError';
import { authenticate } from '../utils/authenticate';
import { clientEvents, fail, ok } from './events';
import type { ClientEventName } from './events';
import { registerGameHandlers } from './handlers/game.handler';
import { handle, reply } from './handlers/handle';
import { registerRoomHandlers } from './handlers/room.handler';
import { gameRoom, userRoom } from './rooms';

// Các sự kiện đã có handler thật; phần còn lại tạm trả NOT_IMPLEMENTED (sau khi kiểm tra payload)
const IMPLEMENTED = new Set<ClientEventName>(['room:create', 'room:join', 'game:move', 'game:resign', 'game:offer_draw', 'game:accept_draw', 'game:decline_draw']);

export const initSocket = (httpServer: HttpServer) => {
  const io = new Server(httpServer, { cors: { origin: env.CLIENT_URL } });
  const service = new GameService(io);

  // Xác thực JWT ngay lúc bắt tay: client gửi auth: { token }
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) return next(new Error('UNAUTHORIZED'));
    try {
      socket.data.user = await authenticate(token);
      next();
    } catch (err) {
      next(new Error(err instanceof AppError ? err.code : 'INTERNAL_ERROR'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as AuthUser;
    socket.join(userRoom(user.id));
    const current = gameManager.findActiveByUser(user.id);
    if (current) socket.join(gameRoom(current.gameId)); // tab mới / kết nối lại nhận được sự kiện của ván đang chơi
    console.log(`[socket] ${user.username} kết nối (${socket.id})`);

    socket.on('disconnect', async (reason) => {
      console.log(`[socket] ${user.username} ngắt: ${reason}`);
      // Hết tab nào còn mở thì hủy phòng đang chờ (chưa có sự kiện hủy phòng)
      if ((await io.in(userRoom(user.id)).fetchSockets()).length > 0) return;
      // Ván đang chơi thì giữ nguyên, đồng hồ vẫn chạy (chưa có vào lại ván)
      try {
        const room = await service.cancelWaiting(user.id);
        if (room) console.log(`[game] hủy phòng ${room.code} vì ${user.username} đã ngắt kết nối`);
      } catch (err) {
        console.error('[game] lỗi khi hủy phòng chờ:', err);
      }
    });

    socket.on('debug:ping', (cb) => reply(cb, ok({ serverTime: Date.now() })));

    registerRoomHandlers(io, socket, service);
    registerGameHandlers(socket, service);
    for (const name of Object.keys(clientEvents) as ClientEventName[]) {
      if (!IMPLEMENTED.has(name)) handle(socket, name, () => fail('NOT_IMPLEMENTED', 'Chưa làm'));
    }
  });

  return io;
};
