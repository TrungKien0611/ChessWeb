import { z } from 'zod';
import { usernameField } from '../auth/auth.schema';

export const userIdParamsSchema = z.object({
  id: z.coerce.number({ error: 'id người dùng không hợp lệ' }).int('id người dùng không hợp lệ').positive('id người dùng không hợp lệ'),
});

export const ratingHistoryQuerySchema = z.object({
  limit: z.coerce.number({ error: 'limit không hợp lệ' }).int('limit không hợp lệ').min(1, 'limit tối thiểu là 1').max(200, 'limit tối đa là 200').default(50),
});

export type RatingHistoryQuery = z.infer<typeof ratingHistoryQuerySchema>;


export const updateMeSchema = z.object({ username: usernameField });

export const changePasswordSchema = z.object({
  currentPassword: z.string({ error: 'Thiếu mật khẩu hiện tại' }).min(1, 'Thiếu mật khẩu hiện tại').max(72, 'Mật khẩu hiện tại không đúng'),
  newPassword: z.string({ error: 'Thiếu mật khẩu mới' }).min(8, 'Mật khẩu mới tối thiểu 8 ký tự').max(72, 'Mật khẩu mới tối đa 72 ký tự'),
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
