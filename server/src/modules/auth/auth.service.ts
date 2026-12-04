import bcrypt from 'bcryptjs';
import type { users } from '@prisma/client';
import { AppError } from '../../utils/AppError';
import { signToken } from '../../utils/jwt';
import { prisma } from '../../utils/prisma';
import type { LoginInput, RegisterInput } from './auth.schema';

export const toPublicUser = (u: users) => ({
  id: u.id,
  username: u.username,
  email: u.email,
  role: u.role,
  status: u.status,
  elo: u.elo,
  wins: u.wins,
  draws: u.draws,
  losses: u.losses,
  created_at: u.created_at,
});

export const register = async ({ username, email, password }: RegisterInput) => {
  const existed = await prisma.users.findFirst({
    where: { OR: [{ email }, { username: { equals: username, mode: 'insensitive' } }] },
    select: { email: true },
  });
  if (existed) {
    throw existed.email === email
      ? new AppError(409, 'EMAIL_TAKEN', 'Email đã được sử dụng')
      : new AppError(409, 'USERNAME_TAKEN', 'Tên đăng nhập đã được sử dụng');
  }

  // elo, wins, draws, losses, role, status lấy giá trị mặc định của CSDL
  const user = await prisma.users.create({
    data: { username, email, password_hash: await bcrypt.hash(password, 10) },
  });
  return { token: signToken(user), user: toPublicUser(user) };
};

export const login = async ({ email, password }: LoginInput) => {
  const user = await prisma.users.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
  }
  if (user.status === 'LOCKED') throw new AppError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa');
  return { token: signToken(user), user: toPublicUser(user) };
};

export const getMe = async (id: number) => {
  const user = await prisma.users.findUnique({ where: { id } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  return toPublicUser(user);
};