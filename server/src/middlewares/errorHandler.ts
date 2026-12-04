import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { AppError } from '../utils/AppError';

const send = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn'));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) return void send(res, err.status, err.code, err.message);
  if (err?.type === 'entity.parse.failed') return void send(res, 400, 'BAD_JSON', 'JSON không hợp lệ');
  if (err?.code === 'P2002') return void send(res, 409, 'CONFLICT', 'Dữ liệu đã tồn tại');
  console.error(err);
  send(res, 500, 'INTERNAL_ERROR', 'Lỗi máy chủ');
};