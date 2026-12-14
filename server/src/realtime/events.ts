import { z } from 'zod';
import { ENGINE_LEVEL_KEYS } from '../game/engineLevels';
import { TIME_CONTROL_KEYS } from '../game/timeControls';

export type Ack<T = unknown> = { ok: true; data?: T } | { ok: false; error: { code: string; message: string } };

export const ok = <T>(data?: T): Ack<T> => ({ ok: true, data });
export const fail = (code: string, message: string): Ack => ({ ok: false, error: { code, message } });

const gameId = z.number({ error: 'Thiếu gameId' }).int('gameId không hợp lệ').positive('gameId không hợp lệ');
const square = z.string({ error: 'Thiếu ô cờ' }).regex(/^[a-h][1-8]$/, 'Ô cờ không hợp lệ');

// Payload client gửi lên. Tên sự kiện: nhóm:hành_động
export const clientEvents = {
  'room:create': z.object({
    timeControl: z.enum(TIME_CONTROL_KEYS, { error: 'Bộ thời gian không hợp lệ' }),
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
  'room:cancel': z.object({}),
  'pve:start': z.object({
    level: z.enum(ENGINE_LEVEL_KEYS, { error: 'Mức độ không hợp lệ' }),
    color: z.enum(['white', 'black', 'random'], { error: 'Màu quân không hợp lệ' }).default('random'),
    timeControl: z.enum(TIME_CONTROL_KEYS, { error: 'Bộ thời gian không hợp lệ' }),
  }),
  'queue:join': z.object({
    timeControl: z.enum(TIME_CONTROL_KEYS, { error: 'Bộ thời gian không hợp lệ' }),
  }),
  'queue:leave': z.object({}),
  'game:rejoin': z.object({ gameId: gameId.optional() }),
  'game:move': z.object({
    gameId,
    from: square,
    to: square,
    promotion: z.enum(['q', 'r', 'b', 'n'], { error: 'Quân phong cấp không hợp lệ' }).optional(),
  }),
  'game:resign': z.object({ gameId }),
  'game:offer_draw': z.object({ gameId }),
  'game:accept_draw': z.object({ gameId }),
  'game:decline_draw': z.object({ gameId }),
  'chat:send': z.object({
    gameId,
    text: z.string({ error: 'Thiếu nội dung' }).trim().min(1, 'Tin nhắn trống').max(200, 'Tin nhắn tối đa 200 ký tự'),
  }),
} as const;

export type ClientEventName = keyof typeof clientEvents;
export type ClientPayload<K extends ClientEventName> = z.infer<(typeof clientEvents)[K]>;