import { env } from '../config/env';
import { createProvider } from '../ai/GeminiProvider';
import type { AIProvider } from '../ai/AIProvider';
import { stockfish } from '../engine/stockfish';
import type { Evaluator } from './analyzer';

/** Các phần có thể thay khi kiểm thử (engine giả, AI giả) mà không phải gọi Stockfish/Gemini thật. */
export const deps: { evaluate: Evaluator; provider: AIProvider | null; dailyLimit: number } = {
  evaluate: (fen, depth) => stockfish.evaluate(fen, { depth, timeoutMs: 60_000 }),
  provider: createProvider(),
  dailyLimit: env.AI_DAILY_LIMIT,
};
