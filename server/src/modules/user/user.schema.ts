import { z } from 'zod';

export const userIdParamsSchema = z.object({
  id: z.coerce.number({ error: 'id người dùng không hợp lệ' }).int('id người dùng không hợp lệ').positive('id người dùng không hợp lệ'),
});

export const ratingHistoryQuerySchema = z.object({
  limit: z.coerce.number({ error: 'limit không hợp lệ' }).int('limit không hợp lệ').min(1, 'limit tối thiểu là 1').max(200, 'limit tối đa là 200').default(50),
});

export type RatingHistoryQuery = z.infer<typeof ratingHistoryQuerySchema>;
