import { AppError } from '../../utils/AppError';
import { prisma } from '../../utils/prisma';
import { playerSummary } from '../game/game.service';
import { rankOf } from '../leaderboard/leaderboard.service';

// Chỉ người chơi thường được xem; admin không có hồ sơ công khai. Không bao giờ trả email, mật khẩu, trạng thái khóa.
const findPlayer = async (id: number) => {
  const u = await prisma.users.findFirst({ where: { id, role: 'PLAYER' }, select: { id: true, username: true, elo: true, created_at: true } });
  if (!u) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  return u;
};

export const getProfile = async (id: number) => {
  const u = await findPlayer(id);
  const [summary, rank] = await Promise.all([playerSummary(u.id, 10), rankOf(u.id)]);
  return { id: u.id, username: u.username, joinedAt: u.created_at, elo: u.elo, rank, ...summary };
};

/** Các điểm Elo theo thời gian (cũ → mới), tối đa `limit` điểm gần nhất. */
export const getRatingHistory = async (id: number, limit: number) => {
  await findPlayer(id);
  const rows = await prisma.rating_history.findMany({
    where: { user_id: id },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    take: limit,
    select: { game_id: true, elo_before: true, elo_after: true, created_at: true },
  });
  return {
    items: rows.reverse().map((r) => ({ gameId: r.game_id, before: r.elo_before, after: r.elo_after, delta: r.elo_after - r.elo_before, at: r.created_at })),
  };
};
