import { z } from 'zod';

export type Ack<T = unknown> = { ok: true; data?: T } | { ok: false; error: { code: string; message: string } };

export const ok = <T>(data?: T): Ack<T> => ({ ok: true, data });
export const fail = (code: string, message: string): Ack => ({ ok: false, error: { code, message } });

const gameId = z.number({ error: 'Thiếu gameId' }).int('gameId không hợp lệ').positive('gameId không hợp lệ');
const square = z.string({ error: 'Thiếu ô cờ' }).regex(/^[a-h][1-8]$/, 'Ô cờ không hợp lệ');

// Payload client gửi lên. Tên sự kiện: nhóm:hành_động
export const clientEvents = {
  'room:create': z.object({
    timeControl: z.enum(['3+2', '5+0', '10+0'], { error: 'Bộ thời gian không hợp lệ' }),
    color: z.enum(['white', 'black', 'random'], { error: 'Màu quân không hợp lệ' }).default('random'),
    rated: z.boolean().default(false),
  }),
  'room:join': z.object({
    code: z
      .string({ error: 'Thiếu mã phòng' })
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6}$/, 'Mã phòng gồm 6 ký tự chữ hoặc số'),
  }),
  'game:rejoin': z.object({ gameId: gameId.optional() }),
  'game:move': z.object({
    gameId,
    from: square,
    to: square,
    promotion: z.enum(['q', 'r', 'b', 'n'], { error: 'Quân phong cấp không hợp lệ' }).optional(),
  }),
  'game:resign': z.object({ gameId }),
  'game:draw_offer': z.object({ gameId }),
  'game:draw_respond': z.object({ gameId, accept: z.boolean({ error: 'Thiếu accept' }) }),
  'chat:send': z.object({
    gameId,
    text: z.string({ error: 'Thiếu nội dung' }).trim().min(1, 'Tin nhắn trống').max(500, 'Tin nhắn tối đa 500 ký tự'),
  }),
} as const;

export type ClientEventName = keyof typeof clientEvents;
export type ClientPayload<K extends ClientEventName> = z.infer<(typeof clientEvents)[K]>;