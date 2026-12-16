import { z } from 'zod';

// Quy tắc tên đăng nhập dùng chung cho đăng ký và đổi tên hiển thị
export const usernameField = z
  .string({ error: 'Thiếu tên đăng nhập' })
  .trim()
  .regex(/^[A-Za-z0-9_]{3,20}$/, 'Tên đăng nhập gồm 3-20 ký tự chữ, số hoặc dấu _');

export const registerSchema = z.object({
  username: usernameField,
  email: z
    .string({ error: 'Thiếu email' })
    .trim()
    .toLowerCase()
    .pipe(z.email('Email không hợp lệ')),
  password: z
    .string({ error: 'Thiếu mật khẩu' })
    .min(8, 'Mật khẩu tối thiểu 8 ký tự')
    .max(72, 'Mật khẩu tối đa 72 ký tự'),
});

export const loginSchema = z.object({
  email: z.string({ error: 'Thiếu email' }).trim().toLowerCase().min(1, 'Thiếu email'),
  password: z.string({ error: 'Thiếu mật khẩu' }).min(1, 'Thiếu mật khẩu'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;