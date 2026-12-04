import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';
import { authenticate } from '../utils/authenticate';

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new AppError(401, 'UNAUTHORIZED', 'Bạn chưa đăng nhập');
  req.user = await authenticate(header.slice(7));
  next();
};