import bcrypt from 'bcryptjs';
import { realtime } from '../../realtime/context';
import { AppError } from '../../utils/AppError';
import { prisma } from '../../utils/prisma';
import { playerSummary } from '../game/game.service';
import { toPublicUser } from '../auth/auth.service';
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

// ---- Tài khoản của chính mình (player và admin đều dùng) ----

const usernameTaken = () => new AppError(409, 'USERNAME_TAKEN', 'Tên đăng nhập đã được sử dụng');

/** Đổi tên hiển thị. Kiểm tra trùng như lúc đăng ký (không phân biệt hoa thường, trừ chính mình). */
export const updateUsername = async (userId: number, username: string) => {
  const me = await prisma.users.findUnique({ where: { id: userId } });
  if (!me) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  if (me.username === username) return toPublicUser(me);

  const taken = await prisma.users.findFirst({ where: { id: { not: userId }, username: { equals: username, mode: 'insensitive' } }, select: { id: true } });
  if (taken) throw usernameTaken();
  let user;
  try {
    user = await prisma.users.update({ where: { id: userId }, data: { username } });
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') throw usernameTaken(); // hai người cùng đổi sang một tên
    throw err;
  }
  // Ván đang chơi/phòng chờ/hàng chờ và các socket đang mở dùng tên mới ngay
  await realtime.service?.renameUser(userId, username);
  realtime.queue?.rename(userId, username);
  return toPublicUser(user);
};

/** Đổi mật khẩu: phải đúng mật khẩu hiện tại. Mật khẩu không bao giờ được ghi log. */
export const changePassword = async (userId: number, currentPassword: string, newPassword: string) => {
  const me = await prisma.users.findUnique({ where: { id: userId } });
  if (!me) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  if (!(await bcrypt.compare(currentPassword, me.password_hash))) throw new AppError(400, 'WRONG_CURRENT_PASSWORD', 'Mật khẩu hiện tại không đúng');
  if (currentPassword === newPassword) throw new AppError(400, 'SAME_PASSWORD', 'Mật khẩu mới phải khác mật khẩu hiện tại');
  await prisma.users.update({ where: { id: userId }, data: { password_hash: await bcrypt.hash(newPassword, 10) } });
  return { changed: true };
};
