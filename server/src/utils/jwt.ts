import jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';

// JWT chứa id và role; hạn lấy từ JWT_EXPIRES_IN (mặc định 7d)
export const signToken = (user: { id: number; role: string }): string =>
  jwt.sign({ id: user.id, role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });

export const verifyToken = (token: string): number => {
  const payload = jwt.verify(token, env.JWT_SECRET);
  const id = typeof payload === 'object' ? payload.id : undefined;
  if (!Number.isInteger(id)) throw new Error('bad token');
  return id;
};