import { Prisma } from '@prisma/client';
import { generateFeedback, buildPromptData } from '../ai/feedback';
import { env } from '../config/env';
import { prisma } from '../utils/prisma';
import { analyzeMoves } from './analyzer';
import type { AnalysisResult } from './analyzer';
import { deps } from './deps';

interface Job {
  gameId: number;
  userId?: number; // người yêu cầu: có thì chạy thêm bước AI sau khi Stockfish xong
}

const RESULT_TEXT = { WHITE_WIN: 'Trắng thắng', BLACK_WIN: 'Đen thắng', DRAW: 'Hòa' } as const;
const waiting: Job[] = [];
const progress = new Map<number, { done: number; total: number }>();
let pumping = false;

export const getProgress = (gameId: number) => progress.get(gameId) ?? null;

/** Hàng đợi trong bộ nhớ, mỗi lần một job. Một ván đang chờ thì chỉ gộp thêm người yêu cầu, không xếp trùng. */
export const enqueue = (gameId: number, userId?: number): void => {
  const queued = waiting.find((j) => j.gameId === gameId);
  if (queued) queued.userId ??= userId;
  else waiting.push({ gameId, userId });
  void pump();
};

const pump = async () => {
  if (pumping) return;
  pumping = true;
  try {
    for (let job = waiting.shift(); job; job = waiting.shift()) {
      try {
        await runJob(job);
      } catch (err) {
        console.error(`[analysis ${job.gameId}] lỗi không mong đợi:`, err);
      }
    }
  } finally {
    pumping = false;
  }
};

/** Tự tạo bản phân tích khi ván người với người kết thúc (không gọi AI). */
export const autoAnalyze = async (gameId: number): Promise<void> => {
  try {
    await prisma.analyses.upsert({ where: { game_id: gameId }, create: { game_id: gameId }, update: {} });
    enqueue(gameId);
  } catch (err) {
    console.error(`[analysis ${gameId}] không tạo được job tự động:`, err);
  }
};

/** Khi khởi động: job PENDING dở dang chạy tiếp; bước AI dở dang bị bỏ (người dùng có thể yêu cầu lại). */
export const resumeAnalyses = async (): Promise<number> => {
  await prisma.analyses.updateMany({ where: { status: 'DONE', ai_feedback: { path: ['status'], equals: 'PENDING' } }, data: { ai_feedback: Prisma.DbNull } });
  const pending = await prisma.analyses.findMany({ where: { status: 'PENDING' }, select: { game_id: true }, orderBy: { id: 'asc' } });
  pending.forEach((p) => enqueue(p.game_id));
  return pending.length;
};

async function runJob(job: Job): Promise<void> {
  let a = await prisma.analyses.findUnique({ where: { game_id: job.gameId } });
  if (!a) return;
  if (a.status === 'PENDING') {
    await runStockfish(job.gameId);
    a = await prisma.analyses.findUnique({ where: { game_id: job.gameId } });
  }
  const pendingAi = (a?.ai_feedback as { status?: string } | null)?.status === 'PENDING';
  if (a?.status === 'DONE' && pendingAi && job.userId) await runAi(job.gameId, job.userId, a.moves_eval as unknown as AnalysisResult);
}

async function runStockfish(gameId: number): Promise<void> {
  try {
    const moves = await prisma.moves.findMany({ where: { game_id: gameId }, orderBy: { ply: 'asc' }, select: { ply: true, san: true, uci: true, fen_after: true } });
    progress.set(gameId, { done: 0, total: moves.length + 1 });
    const result = await analyzeMoves(
      moves.map((m) => ({ ply: m.ply, san: m.san, uci: m.uci, fen: m.fen_after })),
      deps.evaluate,
      env.ANALYSIS_DEPTH,
      (done, total) => progress.set(gameId, { done, total }),
    );
    await prisma.analyses.update({
      where: { game_id: gameId },
      data: { status: 'DONE', engine_depth: result.depth, white_accuracy: result.white.accuracy, black_accuracy: result.black.accuracy, moves_eval: result as unknown as Prisma.InputJsonValue, error_message: null },
    });
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    console.error(`[analysis ${gameId}] Stockfish phân tích lỗi:`, message);
    await prisma.analyses.update({ where: { game_id: gameId }, data: { status: 'FAILED', error_message: message, ai_feedback: Prisma.DbNull } }).catch(() => {});
  } finally {
    progress.delete(gameId);
  }
}

/** Bước AI: lỗi chỉ đánh dấu ai FAILED, phần Stockfish giữ nguyên. */
async function runAi(gameId: number, userId: number, result: AnalysisResult): Promise<void> {
  const provider = deps.provider;
  const model = provider?.model ?? 'none';
  const log = (status: 'ok' | 'error', tokens?: number) => prisma.ai_usage_logs.create({ data: { user_id: userId, game_id: gameId, task: `analysis:${model}`, status, tokens: tokens || null } }).catch(() => {});
  try {
    if (!provider) throw new Error('AI không khả dụng');
    const game = await prisma.games.findUnique({ where: { id: gameId }, select: { result: true } });
    const { feedback, tokens } = await generateFeedback(provider, buildPromptData(result, game?.result ? RESULT_TEXT[game.result] : 'Không rõ'));
    await prisma.analyses.update({ where: { game_id: gameId }, data: { ai_feedback: { status: 'DONE', model, ...feedback } } });
    await log('ok', tokens);
  } catch (err) {
    console.error(`[analysis ${gameId}] bước AI lỗi:`, err instanceof Error ? err.message : err);
    await prisma.analyses.update({ where: { game_id: gameId }, data: { ai_feedback: { status: 'FAILED' } } }).catch(() => {});
    await log('error');
  }
}
