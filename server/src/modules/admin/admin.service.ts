import { randomInt } from 'crypto';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { engineName, levelFromDb } from '../../game/engineLevels';
import { getRealtime, realtime } from '../../realtime/context';
import { userRoom } from '../../realtime/rooms';
import type { AuthUser } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { prisma } from '../../utils/prisma';
import type { AuditQuery, GamesQuery, UsersQuery } from './admin.schema';

type Ctx = { admin: AuthUser; ip?: string };

const paging = (page: number, limit: number) => ({ skip: (page - 1) * limit, take: limit });
const totalPages = (total: number, limit: number) => Math.max(1, Math.ceil(total / limit));

// ---- Audit log ----

/** Bảng audit_logs không có cột đối tượng/lý do/ip nên các thông tin này nằm trong `detail` (JSON). */
const writeAudit = (ctx: Ctx, action: string, target: { type: 'user' | 'game'; id: number; name?: string }, reason?: string) =>
  prisma.audit_logs.create({
    data: {
      user_id: ctx.admin.id,
      action,
      detail: { targetType: target.type, targetId: target.id, targetName: target.name ?? null, reason: reason ?? null, ip: ctx.ip ?? null },
    },
  });

export const listAuditLogs = async ({ page, limit, action }: AuditQuery) => {
  const where: Prisma.audit_logsWhereInput = action ? { action } : {};
  const [total, rows] = await Promise.all([
    prisma.audit_logs.count({ where }),
    prisma.audit_logs.findMany({
      where,
      include: { users: { select: { id: true, username: true } } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      ...paging(page, limit),
    }),
  ]);
  const items = rows.map((r) => {
    const d = (r.detail ?? {}) as Record<string, unknown>;
    return {
      id: r.id,
      action: r.action,
      admin: r.users ? { id: r.users.id, username: r.users.username } : null,
      targetType: (d.targetType as string) ?? null,
      targetId: (d.targetId as number) ?? null,
      targetName: (d.targetName as string) ?? null,
      reason: (d.reason as string) ?? null,
      ip: (d.ip as string) ?? null,
      createdAt: r.created_at,
    };
  });
  return { items, page, limit, total, totalPages: totalPages(total, limit) };
};

// ---- Người dùng ----

export const listUsers = async ({ page, limit, q, role, status }: UsersQuery) => {
  const where: Prisma.usersWhereInput = {
    ...(role && { role }),
    ...(status && { status }),
    ...(q && { OR: [{ username: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] }),
  };
  const [total, rows] = await Promise.all([
    prisma.users.count({ where }),
    prisma.users.findMany({
      where,
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        elo: true,
        status: true,
        created_at: true,
        _count: { select: { games_games_white_idTousers: true, games_games_black_idTousers: true } }, // một truy vấn, không N+1
      },
      orderBy: { id: 'asc' },
      ...paging(page, limit),
    }),
  ]);
  const items = rows.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    elo: u.elo,
    status: u.status,
    createdAt: u.created_at,
    gamesCount: u._count.games_games_white_idTousers + u._count.games_games_black_idTousers,
  }));
  return { items, page, limit, total, totalPages: totalPages(total, limit) };
};

/** Tìm người bị tác động và kiểm tra các ràng buộc quyền (không tự khóa mình, không đụng admin khác). */
const targetUser = async (ctx: Ctx, id: number, { allowSelf }: { allowSelf: boolean }) => {
  const u = await prisma.users.findUnique({ where: { id }, select: { id: true, username: true, role: true, status: true } });
  if (!u) throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
  if (u.id === ctx.admin.id && !allowSelf) throw new AppError(400, 'CANNOT_TARGET_SELF', 'Không thể thực hiện thao tác này với chính mình');
  if (u.role === 'ADMIN' && u.id !== ctx.admin.id) throw new AppError(403, 'CANNOT_TARGET_ADMIN', 'Không thể thao tác với tài khoản quản trị viên khác');
  return u;
};

export const lockUser = async (ctx: Ctx, id: number, reason: string) => {
  const u = await targetUser(ctx, id, { allowSelf: false });
  if (u.status === 'LOCKED') throw new AppError(409, 'ALREADY_LOCKED', 'Tài khoản đã bị khóa');
  // Khóa trước để mọi đăng nhập/kết nối lại từ giờ đều bị từ chối, rồi mới dọn ván và socket
  await prisma.users.update({ where: { id }, data: { status: 'LOCKED' } });
  const { io, service, queue } = getRealtime();
  try {
    await service.forfeitForAdmin(id);
  } catch (err) {
    console.error(`[admin] lỗi khi xử thua ván của user ${id} lúc khóa:`, err);
  }
  queue.leave(id, 'offline');
  io.in(userRoom(id)).disconnectSockets(true);
  await writeAudit(ctx, 'user.lock', { type: 'user', id, name: u.username }, reason);
  return { id, status: 'LOCKED' as const };
};

export const unlockUser = async (ctx: Ctx, id: number, reason?: string) => {
  const u = await targetUser(ctx, id, { allowSelf: false });
  if (u.status !== 'LOCKED') throw new AppError(409, 'NOT_LOCKED', 'Tài khoản không bị khóa');
  await prisma.users.update({ where: { id }, data: { status: 'ACTIVE' } });
  await writeAudit(ctx, 'user.unlock', { type: 'user', id, name: u.username }, reason);
  return { id, status: 'ACTIVE' as const };
};

const CHARSETS = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%&*?'];
const pick = (s: string) => s[randomInt(s.length)];

/** 12 ký tự ngẫu nhiên an toàn (crypto), đủ chữ thường, hoa, số và ký hiệu. */
export const makeTempPassword = (): string => {
  const chars = [...CHARSETS.map(pick), ...Array.from({ length: 8 }, () => pick(CHARSETS.join('')))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
};

export const resetPassword = async (ctx: Ctx, id: number) => {
  const u = await targetUser(ctx, id, { allowSelf: true });
  const tempPassword = makeTempPassword();
  await prisma.users.update({ where: { id }, data: { password_hash: await bcrypt.hash(tempPassword, 10) } });
  await writeAudit(ctx, 'user.reset_password', { type: 'user', id, name: u.username }); // không ghi mật khẩu vào log/audit
  return { id, tempPassword }; // chỉ trả về đúng một lần này
};

// ---- Ván đấu ----

const gameInclude = {
  users_games_white_idTousers: { select: { id: true, username: true } },
  users_games_black_idTousers: { select: { id: true, username: true } },
} satisfies Prisma.gamesInclude;
type GameRow = Prisma.gamesGetPayload<{ include: typeof gameInclude }>;
const RESULT_TEXT = { WHITE_WIN: '1-0', BLACK_WIN: '0-1', DRAW: '1/2-1/2' } as const;

const sideOf = (g: GameRow, color: 'white' | 'black') => {
  const u = color === 'white' ? g.users_games_white_idTousers : g.users_games_black_idTousers;
  if (u) return { id: u.id, username: u.username, isBot: false };
  return g.engine_level ? { id: null, username: engineName(levelFromDb(g.engine_level)), isBot: true } : null;
};

export const listGames = async ({ page, limit, q, status }: GamesQuery) => {
  const asId = q && /^\d+$/.test(q) && q.length < 10 ? Number(q) : undefined;
  const where: Prisma.gamesWhereInput = {
    ...(status && { status }),
    ...(q && {
      OR: [
        ...(asId ? [{ id: asId }] : []),
        { users_games_white_idTousers: { username: { contains: q, mode: 'insensitive' as const } } },
        { users_games_black_idTousers: { username: { contains: q, mode: 'insensitive' as const } } },
      ],
    }),
  };
  const [total, rows] = await Promise.all([
    prisma.games.count({ where }),
    prisma.games.findMany({ where, include: gameInclude, orderBy: { id: 'desc' }, ...paging(page, limit) }),
  ]);
  const items = rows.map((g) => ({
    id: g.id,
    white: sideOf(g, 'white'),
    black: sideOf(g, 'black'),
    status: g.status,
    mode: g.mode,
    timeControl: `${g.base_time_ms / 60_000}+${g.increment_ms / 1000}`,
    rated: g.is_rated,
    startedAt: g.started_at,
    endedAt: g.ended_at,
    createdAt: g.created_at,
    result: g.result ? RESULT_TEXT[g.result] : null,
    endReason: g.end_reason,
  }));
  return { items, page, limit, total, totalPages: totalPages(total, limit) };
};

export const cancelGame = async (ctx: Ctx, id: number, reason: string) => {
  const g = await prisma.games.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!g) throw new AppError(404, 'GAME_NOT_FOUND', 'Không tìm thấy ván');
  if (g.status !== 'ACTIVE' && g.status !== 'WAITING') throw new AppError(409, 'GAME_NOT_CANCELLABLE', 'Ván đã kết thúc hoặc đã bị hủy, không thể hủy');
  const { service } = getRealtime();
  const inMemory = await service.cancelByAdmin(id);
  if (!inMemory) {
    // Không còn trong bộ nhớ (ví dụ sót sau khi server khởi động lại): chỉ cần đánh dấu hủy trong CSDL
    await prisma.games.updateMany({ where: { id, status: { in: ['WAITING', 'ACTIVE'] } }, data: { status: 'ABORTED', ended_at: new Date(), turn_started_at: null } });
  }
  await writeAudit(ctx, 'game.cancel', { type: 'game', id }, reason);
  return { id, status: 'ABORTED' as const };
};

// ---- Thống kê ----

const TZ = 'Asia/Ho_Chi_Minh';
const DAYS = 14;
type DayRow = { day: string; count: number };

const perDay = (table: 'users' | 'games') =>
  prisma.$queryRaw<DayRow[]>`
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COALESCE(c.n, 0)::int AS count
    FROM generate_series((now() AT TIME ZONE ${TZ})::date - ${DAYS - 1}::int, (now() AT TIME ZONE ${TZ})::date, interval '1 day') AS d(day)
    LEFT JOIN (
      SELECT (created_at AT TIME ZONE ${TZ})::date AS day, count(*) AS n
      FROM ${Prisma.raw(table)}
      WHERE created_at >= ((now() AT TIME ZONE ${TZ})::date - ${DAYS - 1}::int) AT TIME ZONE ${TZ}
      GROUP BY 1
    ) c ON c.day = d.day::date
    ORDER BY d.day`;

export const getStats = async () => {
  const [totalUsers, totalGames, activeGames, lockedUsers, registrations, games] = await Promise.all([
    prisma.users.count(),
    prisma.games.count(),
    prisma.games.count({ where: { status: 'ACTIVE' } }),
    prisma.users.count({ where: { status: 'LOCKED' } }),
    perDay('users'),
    perDay('games'),
  ]);
  // Online = số người có ít nhất một socket (mỗi người có một room user:<id>)
  let online = 0;
  for (const [name, sockets] of realtime.io?.sockets.adapter.rooms ?? []) if (name.startsWith('user:') && sockets.size > 0) online++;
  return {
    totalUsers,
    onlineUsers: online,
    totalGames,
    activeGames,
    gamesToday: games[games.length - 1]?.count ?? 0,
    lockedUsers,
    newUsersByDay: registrations,
    gamesByDay: games,
  };
};
