import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../../middlewares/requireAuth';
import { validate } from '../../middlewares/validate';
import * as controller from './auth.controller';
import { loginSchema, registerSchema } from './auth.schema';

const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Đăng nhập quá nhiều lần, vui lòng thử lại sau 1 phút' } },
});

const router = Router();
router.post('/register', validate(registerSchema), controller.register);
router.post('/login', loginLimiter, validate(loginSchema), controller.login);
router.get('/me', requireAuth, controller.me);

export default router;