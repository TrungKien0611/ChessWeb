import type { Socket } from 'socket.io';
import { GameError } from '../../game/errors';
import { clientEvents, fail } from '../events';
import type { Ack, ClientEventName, ClientPayload } from '../events';
import type { z } from 'zod';

export const reply = (cb: unknown, ack: Ack) => {
  if (typeof cb === 'function') cb(ack);
};

/** Đăng ký một sự kiện: kiểm tra payload bằng Zod, chạy handler, gửi ack. Lỗi của game được đổi thành ack lỗi. */
export function handle<K extends ClientEventName>(socket: Socket, event: K, fn: (payload: ClientPayload<K>) => Ack | Promise<Ack>) {
  const schema = clientEvents[event] as unknown as z.ZodType<ClientPayload<K>>;
  socket.on(event as string, async (...args: unknown[]) => {
    const cb = args[args.length - 1];
    const raw = typeof args[0] === 'function' ? undefined : args[0];
    const parsed = schema.safeParse(raw ?? {});
    if (!parsed.success) return reply(cb, fail('VALIDATION_ERROR', parsed.error.issues.map((i) => i.message).join('; ')));
    try {
      reply(cb, await fn(parsed.data));
    } catch (err) {
      if (err instanceof GameError) return reply(cb, fail(err.code, err.message));
      console.error(`[socket] lỗi ở ${event}:`, err);
      reply(cb, fail('INTERNAL_ERROR', 'Lỗi máy chủ'));
    }
  });
}
