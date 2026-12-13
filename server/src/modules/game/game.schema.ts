import { z } from 'zod';

export const historyQuerySchema = z.object({
  page: z.coerce.number({ error: 'page không hợp lệ' }).int('page không hợp lệ').min(1, 'page tối thiểu là 1').default(1),
  limit: z.coerce.number({ error: 'limit không hợp lệ' }).int('limit không hợp lệ').min(1, 'limit tối thiểu là 1').max(50, 'limit tối đa là 50').default(10),
  result: z.enum(['all', 'win', 'loss', 'draw'], { error: 'result phải là all, win, loss hoặc draw' }).default('all'),
});

export const gameIdParamsSchema = z.object({
  id: z.coerce.number({ error: 'id ván không hợp lệ' }).int('id ván không hợp lệ').positive('id ván không hợp lệ'),
});

export type HistoryQuery = z.infer<typeof historyQuerySchema>;
