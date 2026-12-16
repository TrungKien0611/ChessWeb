import type { RequestHandler } from 'express';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../../middlewares/requireAuth';
import { validate, validateParams, validateQuery } from '../../middlewares/validate';
import { getStats } from '../game/game.service';
import { changePasswordSchema, ratingHistoryQuerySchema, updateMeSchema, userIdParamsSchema } from './user.schema';
import type { ChangePasswordInput, RatingHistoryQuery } from './user.schema';
import { changePassword, getProfile, getRatingHistory, updateUsername } from './user.service';

const stats: RequestHandler = async (req, res) => {
  res.json({ data: await getStats(req.user!) });
};

const profile: RequestHandler = async (_req, res) => {
  res.json({ data: await getProfile((res.locals.params as { id: number }).id) });
};

const ratingHistory: RequestHandler = async (_req, res) => {
  res.json({ data: await getRatingHistory((res.locals.params as { id: number }).id, (res.locals.query as RatingHistoryQuery).limit) });
};

const rename: RequestHandler = async (req, res) => {
  res.json({ data: await updateUsername(req.user!.id, req.body.username) });
};

const password: RequestHandler = async (req, res) => {
  const { currentPassword, newPassword } = req.body as ChangePasswordInput;
  res.json({ data: await changePassword(req.user!.id, currentPassword, newPassword) });
};

// Tối đa 5 lần/phút cho mỗi người dùng (tính theo tài khoản, không theo IP)
const passwordLimiter = rateLimit({
  windowMs: 60_000,
  limit: 5,
  keyGenerator: (req) => `user:${req.user!.id}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Bạn thử đổi mật khẩu quá nhiều lần, vui lòng thử lại sau 1 phút' } },
});

const router = Router();
router.use(requireAuth);
router.get('/me/stats', stats); // các route /me đặt trước các route :id
router.patch('/me', validate(updateMeSchema), rename);
router.post('/me/password', passwordLimiter, validate(changePasswordSchema), password);
router.get('/:id/profile', validateParams(userIdParamsSchema), profile);
router.get('/:id/rating-history', validateParams(userIdParamsSchema), validateQuery(ratingHistoryQuerySchema), ratingHistory);

export default router;
