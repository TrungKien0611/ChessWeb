import type { AuthUser } from '../types/express';
import { AppError } from './AppError';
import { verifyToken } from './jwt';
import { prisma } from './prisma';

export const authenticate = async (token: string): Promise<AuthUser> => {
  let id: number;
  try {
    id = verifyToken(token);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
  }

  const user = await prisma.users.findUnique({ where: { id } });
  if (!user) throw new AppError(401, 'INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
  if (user.status === 'LOCKED') throw new AppError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa');

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    status: user.status,
    elo: user.elo,
  };
};