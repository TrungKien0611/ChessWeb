import { z } from 'zod';

export const leaderboardQuerySchema = z.object({
  page: z.coerce.number({ error: 'page không hợp lệ' }).int('page không hợp lệ').min(1, 'page tối thiểu là 1').default(1),
  limit: z.coerce.number({ error: 'limit không hợp lệ' }).int('limit không hợp lệ').min(1, 'limit tối thiểu là 1').max(100, 'limit tối đa là 100').default(20),
});

export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
