import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../utils/AppError';

export const validate =
  (schema: ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      throw new AppError(400, 'VALIDATION_ERROR', result.error.issues.map((i) => i.message).join('; '));
    }
    req.body = result.data;
    next();
  };

// Express 5: req.query là getter chỉ đọc, nên kết quả đã kiểm tra được đặt vào res.locals
const validateOn =
  (part: 'query' | 'params') =>
  (schema: ZodType): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      throw new AppError(400, 'VALIDATION_ERROR', result.error.issues.map((i) => i.message).join('; '));
    }
    res.locals[part] = result.data;
    next();
  };

export const validateQuery = validateOn('query');
export const validateParams = validateOn('params');
