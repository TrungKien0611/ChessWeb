import { defineConfig } from 'vitest/config';

// Test chạy trong bộ nhớ: không cần CSDL, Stockfish hay mạng. Biến môi trường giả chỉ để src/config/env.ts đọc được.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    reporters: ['default', './tests/tongKet.ts'],
    env: {
      DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
      JWT_SECRET: 'test_secret_khong_dung_that_1234567890',
      STOCKFISH_PATH: '',
    },
  },
});
