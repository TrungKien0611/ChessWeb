import type { RequestHandler } from 'express';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth';
import { validateParams, validateQuery } from '../../middlewares/validate';
import { getStats } from '../game/game.service';
import { ratingHistoryQuerySchema, userIdParamsSchema } from './user.schema';
import type { RatingHistoryQuery } from './user.schema';
import { getProfile, getRatingHistory } from './user.service';

const stats: RequestHandler = async (req, res) => {
  res.json({ data: await getStats(req.user!) });
};

const profile: RequestHandler = async (_req, res) => {
  res.json({ data: await getProfile((res.locals.params as { id: number }).id) });
};

const ratingHistory: RequestHandler = async (_req, res) => {
  res.json({ data: await getRatingHistory((res.locals.params as { id: number }).id, (res.locals.query as RatingHistoryQuery).limit) });
};

const router = Router();
router.use(requireAuth);
router.get('/me/stats', stats); // đặt trước các route :id
router.get('/:id/profile', validateParams(userIdParamsSchema), profile);
router.get('/:id/rating-history', validateParams(userIdParamsSchema), validateQuery(ratingHistoryQuerySchema), ratingHistory);

export default router;
