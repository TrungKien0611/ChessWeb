import type { RequestHandler } from 'express';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth';
import { getStats } from '../game/game.service';

const stats: RequestHandler = async (req, res) => {
  res.json({ data: await getStats(req.user!) });
};

const router = Router();
router.get('/me/stats', requireAuth, stats);

export default router;
