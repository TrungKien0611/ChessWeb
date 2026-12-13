import { Prisma } from '@prisma/client';
import { prisma } from '../../utils/prisma';
import type { LeaderboardQuery } from './leaderboard.schema';

// Được xếp hạng: tài khoản đang hoạt động, không phải admin, đã chơi ít nhất 1 ván xếp hạng (users.wins/draws/losses chỉ tăng khi ván xếp hạng kết thúc).
// Thứ tự: Elo giảm dần, bằng Elo thì nhiều ván hơn đứng trước, cuối cùng theo id để thứ tự luôn cố định.
const ELIGIBLE = Prisma.sql`status = 'ACTIVE' AND role = 'PLAYER' AND (wins + draws + losses) > 0`;

export const winRateOf = (wins: number, games: number) => (games === 0 ? 0 : Math.round((wins / games) * 1000) / 10); // phần trăm, 1 chữ số thập phân

interface Row {
  id: number;
  username: string;
  elo: number;
  wins: number;
  draws: number;
  losses: number;
}

const toEntry = (r: Row, rank: number | null) => {
  const games = r.wins + r.draws + r.losses;
  return { rank, id: r.id, username: r.username, elo: r.elo, games, winRate: winRateOf(r.wins, games) };
};

/** Hạng toàn cầu của một người; null nếu chưa đủ điều kiện xếp hạng. */
export const rankOf = async (userId: number): Promise<number | null> => {
  const u = await prisma.users.findUnique({ where: { id: userId }, select: { id: true, elo: true, wins: true, draws: true, losses: true, status: true, role: true } });
  if (!u || u.status !== 'ACTIVE' || u.role !== 'PLAYER') return null;
  const games = u.wins + u.draws + u.losses;
  if (games === 0) return null;
  const [{ n }] = await prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS n FROM users
    WHERE ${ELIGIBLE} AND (elo > ${u.elo} OR (elo = ${u.elo} AND (wins + draws + losses) > ${games}) OR (elo = ${u.elo} AND (wins + draws + losses) = ${games} AND id < ${u.id}))`);
  return n + 1;
};

export const getLeaderboard = async (viewer: { id: number; username: string; elo: number }, { page, limit }: LeaderboardQuery) => {
  const [rows, [{ total }], myRank, mine] = await Promise.all([
    prisma.$queryRaw<Row[]>(Prisma.sql`
      SELECT id, username, elo, wins, draws, losses FROM users WHERE ${ELIGIBLE}
      ORDER BY elo DESC, (wins + draws + losses) DESC, id ASC LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
    prisma.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT COUNT(*)::int AS total FROM users WHERE ${ELIGIBLE}`),
    rankOf(viewer.id),
    prisma.users.findUnique({ where: { id: viewer.id }, select: { id: true, username: true, elo: true, wins: true, draws: true, losses: true } }),
  ]);
  return {
    items: rows.map((r, i) => toEntry(r, (page - 1) * limit + i + 1)),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    me: mine ? toEntry(mine, myRank) : null, // rank null: chưa có ván xếp hạng nào
  };
};
