import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'thiếu DATABASE_URL'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET phải dài ít nhất 16 ký tự'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  STOCKFISH_PATH: z.string().optional(),
  ANALYSIS_DEPTH: z.coerce.number().int().min(1).max(30).default(12), // độ sâu Stockfish khi phân tích ván
  AI_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  GEMINI_API_KEY: z.string().optional(), // thiếu khóa thì bỏ qua bước AI
  GEMINI_MODEL: z.string().optional(),
  AI_DAILY_LIMIT: z.coerce.number().int().min(0).default(10), // số lượt gọi AI tối đa mỗi người mỗi ngày
  ABANDON_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000), // offline liên tục quá thời gian này thì xử thua (bỏ ván)
  WAITING_GRACE_MS: z.coerce.number().int().positive().default(30_000), // chủ phòng chờ mất kết nối: giữ phòng thêm bấy lâu
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  console.error(`Lỗi file .env: ${msg}`);
  process.exit(1);
}

export const env = parsed.data;