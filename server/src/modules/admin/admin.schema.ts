import { z } from 'zod';

const page = z.coerce.number({ error: 'page không hợp lệ' }).int('page không hợp lệ').min(1, 'page tối thiểu là 1').default(1);
const limit = z.coerce.number({ error: 'limit không hợp lệ' }).int('limit không hợp lệ').min(1, 'limit tối thiểu là 1').max(100, 'limit tối đa là 100').default(20);
const text = z.string().trim().max(100, 'Từ khóa tối đa 100 ký tự').optional();
// Query rỗng (?role=) coi như không lọc
const emptyToUndef = (v: unknown) => (v === '' ? undefined : v);

export const usersQuerySchema = z.object({
  page,
  limit,
  q: z.preprocess(emptyToUndef, text),
  role: z.preprocess(emptyToUndef, z.enum(['PLAYER', 'ADMIN'], { error: 'role không hợp lệ' }).optional()),
  status: z.preprocess(emptyToUndef, z.enum(['ACTIVE', 'LOCKED'], { error: 'status không hợp lệ' }).optional()),
});

export const gamesQuerySchema = z.object({
  page,
  limit,
  q: z.preprocess(emptyToUndef, text),
  status: z.preprocess(emptyToUndef, z.enum(['WAITING', 'ACTIVE', 'FINISHED', 'ABORTED'], { error: 'status không hợp lệ' }).optional()),
});

export const AUDIT_ACTIONS = ['user.lock', 'user.unlock', 'user.reset_password', 'game.cancel'] as const;
export const auditQuerySchema = z.object({
  page,
  limit,
  action: z.preprocess(emptyToUndef, z.enum(AUDIT_ACTIONS, { error: 'action không hợp lệ' }).optional()),
});

export const idParamSchema = z.object({
  id: z.coerce.number({ error: 'id không hợp lệ' }).int('id không hợp lệ').min(1, 'id không hợp lệ'),
});

const reason = (required: boolean) => {
  const base = z.string({ error: 'Lý do không hợp lệ' }).trim().max(200, 'Lý do tối đa 200 ký tự');
  return required ? base.min(1, 'Vui lòng nhập lý do') : base.optional();
};
export const lockBodySchema = z.object({ reason: reason(true) });
export const cancelBodySchema = z.object({ reason: reason(true) });
export const unlockBodySchema = z.object({ reason: reason(false) });

export type UsersQuery = z.infer<typeof usersQuerySchema>;
export type GamesQuery = z.infer<typeof gamesQuerySchema>;
export type AuditQuery = z.infer<typeof auditQuerySchema>;
