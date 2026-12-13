import type { RequestHandler } from 'express';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth';
import { validateQuery } from '../../middlewares/validate';
import { leaderboardQuerySchema } from './leaderboard.schema';
import type { LeaderboardQuery } from './leaderboard.schema';
import { getLeaderboard } from './leaderboard.service';

const list: RequestHandler = async (req, res) => {
  res.json({ data: await getLeaderboard(req.user!, res.locals.query as LeaderboardQuery) });
};

const router = Router();
router.get('/', requireAuth, validateQuery(leaderboardQuerySchema), list);

export default router;
