import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { GameService } from '../game/GameService';
import { MatchQueue } from '../game/MatchQueue';
import type { AuthUser } from '../types/express';
import { AppError } from '../utils/AppError';
import { authenticate } from '../utils/authenticate';
import { clientEvents, fail, ok } from './events';
import type { ClientEventName } from './events';
import { registerGameHandlers } from './handlers/game.handler';
import { handle, reply } from './handlers/handle';
import { registerQueueHandlers } from './handlers/queue.handler';
import { registerRoomHandlers } from './handlers/room.handler';
import { realtime } from './context';
import { userRoom } from './rooms';

// Các sự kiện đã có handler thật; phần còn lại tạm trả NOT_IMPLEMENTED (sau khi kiểm tra payload)
const IMPLEMENTED = new Set<ClientEventName>(['room:create', 'room:join', 'room:cancel', 'pve:start', 'game:move', 'game:resign', 'game:offer_draw', 'game:accept_draw', 'game:decline_draw', 'game:rejoin', 'queue:join', 'queue:leave', 'chat:send']);

export const initSocket = (httpServer: HttpServer) => {
  const io = new Server(httpServer, { cors: { origin: env.CLIENT_URL } });
  const service = new GameService(io);
  const queue = new MatchQueue(io, service);
  Object.assign(realtime, { io, service, queue });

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
    // Đang có ván/phòng thì vào room của ván và nhận game:state (F5 ở trang nào cũng khôi phục được)
    service.onConnect(socket, user.id).catch((err) => console.error('[game] lỗi khi gửi game:state lúc kết nối:', err));
    console.log(`[socket] ${user.username} kết nối (${socket.id})`);

    socket.on('disconnect', async (reason) => {
      console.log(`[socket] ${user.username} ngắt: ${reason}`);
      // Còn tab nào mở thì chưa tính là offline
      if ((await io.in(userRoom(user.id)).fetchSockets()).length > 0) return;
      queue.leave(user.id, 'offline'); // mất hết socket thì tự rời hàng chờ ghép nhanh
      try {
        await service.onOffline(user.id);
      } catch (err) {
        console.error('[game] lỗi khi xử lý người chơi offline:', err);
      }
    });

    socket.on('debug:ping', (cb) => reply(cb, ok({ serverTime: Date.now() })));

    registerRoomHandlers(io, socket, service, queue);
    registerQueueHandlers(socket, queue);
    registerGameHandlers(socket, service);
    for (const name of Object.keys(clientEvents) as ClientEventName[]) {
      if (!IMPLEMENTED.has(name)) handle(socket, name, () => fail('NOT_IMPLEMENTED', 'Chưa làm'));
    }
  });

  return { io, service };
};
