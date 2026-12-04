import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import type { AuthUser } from '../types/express';
import { AppError } from '../utils/AppError';
import { authenticate } from '../utils/authenticate';
import { clientEvents, fail, ok } from './events';
import type { Ack } from './events';

const reply = (cb: unknown, ack: Ack) => {
  if (typeof cb === 'function') cb(ack);
};

export const initSocket = (httpServer: HttpServer) => {
  const io = new Server(httpServer, { cors: { origin: env.CLIENT_URL } });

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
    socket.join(`user:${user.id}`);
    console.log(`[socket] ${user.username} kết nối (${socket.id})`);
    socket.on('disconnect', (reason) => console.log(`[socket] ${user.username} ngắt: ${reason}`));

    socket.on('debug:ping', (cb) => reply(cb, ok({ serverTime: Date.now() })));

    // Tạm thời: kiểm tra payload bằng Zod rồi trả NOT_IMPLEMENTED. Sẽ thay bằng handlers/ thật ở các bước sau.
    for (const [name, schema] of Object.entries(clientEvents)) {
      socket.on(name, (...args: unknown[]) => {
        const cb = args[args.length - 1];
        const payload = typeof args[0] === 'function' ? undefined : args[0];
        const result = schema.safeParse(payload ?? {});
        if (!result.success) {
          return reply(cb, fail('VALIDATION_ERROR', result.error.issues.map((i) => i.message).join('; ')));
        }
        reply(cb, fail('NOT_IMPLEMENTED', 'Chưa làm'));
      });
    }
  });

  return io;
};