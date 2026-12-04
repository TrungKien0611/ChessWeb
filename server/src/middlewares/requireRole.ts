import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';

export const requireRole =
  (...roles: Array<'PLAYER' | 'ADMIN'>): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Bạn chưa đăng nhập');
    if (!roles.includes(req.user.role)) throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền');
    next();
  };