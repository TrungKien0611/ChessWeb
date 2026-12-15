import { Prisma } from '@prisma/client';
import type { analyses } from '@prisma/client';
import { AppError } from '../utils/AppError';
import { prisma } from '../utils/prisma';
import type { AnalysisResult } from './analyzer';
import { deps } from './deps';
import { enqueue, getProgress } from './queue';

type Viewer = { id: number; role: string };

export interface AnalysisView {
  status: 'NONE' | 'PENDING' | 'DONE' | 'FAILED';
  progress?: { done: number; total: number };
  error?: string;
  result?: AnalysisResult;
  ai?: { status: 'PENDING' | 'DONE' | 'FAILED'; model?: string; summary?: string; keyMoments?: unknown[]; tips?: string[] } | null;
  aiAvailable: boolean; // server có bật AI (đủ khóa) hay không
}

const view = (a: analyses | null): AnalysisView => {
  const aiAvailable = deps.provider !== null;
  if (!a) return { status: 'NONE', aiAvailable };
  const status = a.status as 'PENDING' | 'DONE' | 'FAILED';
  const ai = a.ai_feedback as AnalysisView['ai'];
  return {
    status,
    ...(status === 'PENDING' && { progress: getProgress(a.game_id) ?? { done: 0, total: 0 } }),
    ...(status === 'FAILED' && { error: a.error_message ?? 'Phân tích thất bại' }),
    ...(status === 'DONE' && { result: a.moves_eval as unknown as AnalysisResult }),
    ...(ai && { ai }),
    aiAvailable,
  };
};

/** Chỉ người chơi của ván hoặc admin; ván phải đã kết thúc. */
const loadGame = async (gameId: number, viewer: Viewer) => {
  const g = await prisma.games.findUnique({ where: { id: gameId }, select: { id: true, status: true, white_id: true, black_id: true } });
  if (!g) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy ván');
  if (g.white_id !== viewer.id && g.black_id !== viewer.id && viewer.role !== 'ADMIN') throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền xem ván này');
  if (g.status !== 'FINISHED') throw new AppError(409, 'GAME_NOT_FINISHED', 'Ván chưa kết thúc nên chưa phân tích được');
  return g;
};

export const getAnalysis = async (gameId: number, viewer: Viewer): Promise<AnalysisView> => {
  await loadGame(gameId, viewer);
  return view(await prisma.analyses.findUnique({ where: { game_id: gameId } }));
};

/** Ngày hiện tại theo giờ Việt Nam (UTC+7), dùng để đếm lượt gọi AI trong ngày. */
const startOfToday = () => {
  const vn = new Date(Date.now() + 7 * 3600_000);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - 7 * 3600_000);
};
const aiCallsToday = (userId: number) => prisma.ai_usage_logs.count({ where: { user_id: userId, status: { in: ['ok', 'error'] }, created_at: { gte: startOfToday() } } });

/**
 * Yêu cầu phân tích. Đã DONE thì trả luôn (chỉ chạy thêm bước AI nếu chưa có hoặc đã lỗi); FAILED thì chạy lại.
 * `limited = true` khi vượt giới hạn AI: vẫn trả phần Stockfish nhưng không gọi AI.
 */
export const requestAnalysis = async (gameId: number, viewer: Viewer): Promise<{ data: AnalysisView; limited: boolean }> => {
  await loadGame(gameId, viewer);
  let a = await prisma.analyses.findUnique({ where: { game_id: gameId } });
  const aiStatus = (a?.ai_feedback as { status?: string } | null)?.status;
  const wantsAi = deps.provider !== null && aiStatus !== 'DONE' && aiStatus !== 'PENDING';

  let limited = false;
  if (wantsAi && (await aiCallsToday(viewer.id)) >= deps.dailyLimit) {
    limited = true;
    await prisma.ai_usage_logs.create({ data: { user_id: viewer.id, game_id: gameId, task: `analysis:${deps.provider!.model}`, status: 'rate_limited' } });
  }
  const useAi = wantsAi && !limited;
  const aiPending = useAi ? { ai_feedback: { status: 'PENDING' } } : {};

  if (!a) {
    a = await prisma.analyses.upsert({ where: { game_id: gameId }, create: { game_id: gameId, ...aiPending }, update: {} });
    enqueue(gameId, useAi ? viewer.id : undefined);
  } else if (a.status === 'FAILED') {
    a = await prisma.analyses.update({ where: { game_id: gameId }, data: { status: 'PENDING', error_message: null, ai_feedback: useAi ? { status: 'PENDING' } : Prisma.DbNull } });
    enqueue(gameId, useAi ? viewer.id : undefined);
  } else if (useAi) {
    a = await prisma.analyses.update({ where: { game_id: gameId }, data: { ai_feedback: { status: 'PENDING' } } });
    enqueue(gameId, viewer.id); // PENDING: Stockfish đang/sắp chạy; DONE: chỉ chạy bước AI
  }
  return { data: view(a), limited };
};
