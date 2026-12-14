import type { Prisma } from '@prisma/client';
import { engineName, levelFromDb } from '../../game/engineLevels';
import { AppError } from '../../utils/AppError';
import { prisma } from '../../utils/prisma';
import { rankOf, winRateOf } from '../leaderboard/leaderboard.service';
import type { HistoryQuery } from './game.schema';

type Outcome = 'win' | 'loss' | 'draw';
type Color = 'white' | 'black';
const RESULT_TEXT = { WHITE_WIN: '1-0', BLACK_WIN: '0-1', DRAW: '1/2-1/2' } as const;

// Một lần truy vấn lấy luôn người chơi, số nước và Elo trước ván (nếu đã ghi): không bị N+1
const listInclude = {
  users_games_white_idTousers: { select: { id: true, username: true, elo: true } },
  users_games_black_idTousers: { select: { id: true, username: true, elo: true } },
  rating_history: { select: { user_id: true, elo_before: true } },
  _count: { select: { moves: true } },
} satisfies Prisma.gamesInclude;

type ListRow = Prisma.gamesGetPayload<{ include: typeof listInclude }>;

const timeControlOf = (g: { base_time_ms: number; increment_ms: number }) => `${g.base_time_ms / 60_000}+${g.increment_ms / 1000}`;

const outcomeOf = (g: { result: keyof typeof RESULT_TEXT | null }, color: Color | null): Outcome | null => {
  if (!g.result || !color) return null;
  if (g.result === 'DRAW') return 'draw';
  return (g.result === 'WHITE_WIN') === (color === 'white') ? 'win' : 'loss';
};

const colorOf = (g: { white_id: number | null; black_id: number | null }, userId: number): Color | null =>
  g.white_id === userId ? 'white' : g.black_id === userId ? 'black' : null;

const sideOf = (g: ListRow, color: Color) => {
  const u = color === 'white' ? g.users_games_white_idTousers : g.users_games_black_idTousers;
  // Ván đấu máy: bên không có người là Stockfish (không có id, không có Elo)
  if (!u) return g.engine_level ? { id: null, username: engineName(levelFromDb(g.engine_level)), elo: null, isBot: true } : null;
  // Elo lúc đó lấy từ rating_history; chưa tính Elo thì để null
  return { id: u.id, username: u.username, elo: g.rating_history.find((r) => r.user_id === u.id)?.elo_before ?? null, isBot: false };
};

const toListItem = (g: ListRow, userId: number) => {
  const color = colorOf(g, userId)!;
  return {
    id: g.id,
    mode: g.mode, // PVP hoặc PVE (đấu máy)
    opponent: sideOf(g, color === 'white' ? 'black' : 'white'),
    color,
    outcome: outcomeOf(g, color),
    result: g.result ? RESULT_TEXT[g.result] : null,
    reason: g.end_reason,
    timeControl: timeControlOf(g),
    movesCount: g._count.moves,
    rated: g.is_rated,
    endedAt: g.ended_at,
  };
};

const mine = (userId: number): Prisma.gamesWhereInput => ({ status: 'FINISHED', OR: [{ white_id: userId }, { black_id: userId }] });

/** Điều kiện kết quả theo góc nhìn của `userId`. */
const outcomeWhere = (userId: number, outcome: Outcome): Prisma.gamesWhereInput => {
  if (outcome === 'draw') return { status: 'FINISHED', result: 'DRAW', OR: [{ white_id: userId }, { black_id: userId }] };
  const won: Prisma.gamesWhereInput[] = [
    { white_id: userId, result: 'WHITE_WIN' },
    { black_id: userId, result: 'BLACK_WIN' },
  ];
  const lost: Prisma.gamesWhereInput[] = [
    { white_id: userId, result: 'BLACK_WIN' },
    { black_id: userId, result: 'WHITE_WIN' },
  ];
  return { status: 'FINISHED', OR: outcome === 'win' ? won : lost };
};

const recentFirst: Prisma.gamesOrderByWithRelationInput[] = [{ ended_at: 'desc' }, { id: 'desc' }];

export const listHistory = async (userId: number, { page, limit, result }: HistoryQuery) => {
  const where = result === 'all' ? mine(userId) : outcomeWhere(userId, result);
  const [total, rows] = await Promise.all([
    prisma.games.count({ where }),
    prisma.games.findMany({ where, include: listInclude, orderBy: recentFirst, skip: (page - 1) * limit, take: limit }),
  ]);
  return { items: rows.map((g) => toListItem(g, userId)), page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
};

export const getGameDetail = async (gameId: number, viewer: { id: number; role: string }) => {
  const g = await prisma.games.findUnique({
    where: { id: gameId },
    include: { ...listInclude, moves: { orderBy: { ply: 'asc' } } },
  });
  if (!g) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy ván');
  const color = colorOf(g, viewer.id);
  if (!color && viewer.role !== 'ADMIN') throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền xem ván này');
  if (g.status !== 'FINISHED') throw new AppError(409, 'GAME_NOT_FINISHED', 'Ván chưa kết thúc nên chưa xem lại được');

  return {
    id: g.id,
    mode: g.mode,
    white: sideOf(g, 'white'),
    black: sideOf(g, 'black'),
    myColor: color, // null khi ADMIN xem ván của người khác
    outcome: outcomeOf(g, color),
    result: g.result ? RESULT_TEXT[g.result] : null,
    reason: g.end_reason,
    timeControl: timeControlOf(g),
    rated: g.is_rated,
    startedAt: g.started_at,
    endedAt: g.ended_at,
    pgn: g.pgn,
    moves: g.moves.map((m) => ({ ply: m.ply, san: m.san, uci: m.uci, fen: m.fen_after, timeSpentMs: m.time_spent_ms, clockAfterMs: m.clock_after_ms })),
  };
};

/** Số ván thắng/hòa/thua (mọi ván đã kết thúc) và các ván gần nhất của một người. */
export const playerSummary = async (userId: number, recentCount: number) => {
  const [games, wins, draws, losses, recent] = await Promise.all([
    prisma.games.count({ where: mine(userId) }),
    prisma.games.count({ where: outcomeWhere(userId, 'win') }),
    prisma.games.count({ where: outcomeWhere(userId, 'draw') }),
    prisma.games.count({ where: outcomeWhere(userId, 'loss') }),
    prisma.games.findMany({ where: mine(userId), include: listInclude, orderBy: recentFirst, take: recentCount }),
  ]);
  return {
    games,
    wins,
    draws,
    losses,
    winRate: winRateOf(wins, games),
    recent: recent.map((g) => toListItem(g, userId)),
  };
};

export const getStats = async (user: { id: number; elo: number }) => {
  const [summary, rank] = await Promise.all([playerSummary(user.id, 5), rankOf(user.id)]);
  return { ...summary, elo: user.elo, rank };
};
