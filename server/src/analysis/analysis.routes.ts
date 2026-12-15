import type { RequestHandler } from 'express';
import { Router } from 'express';
import { requireAuth } from '../middlewares/requireAuth';
import { validateParams } from '../middlewares/validate';
import { gameIdParamsSchema } from '../modules/game/game.schema';
import { getAnalysis, requestAnalysis } from './service';

const idOf = (res: Parameters<RequestHandler>[1]) => (res.locals.params as { id: number }).id;

const router = Router();
router.use(requireAuth);
router.get('/:id/analysis', validateParams(gameIdParamsSchema), async (req, res) => {
  res.json({ data: await getAnalysis(idOf(res), req.user!) });
});
router.post('/:id/analysis', validateParams(gameIdParamsSchema), async (req, res) => {
  const { data, limited } = await requestAnalysis(idOf(res), req.user!);
  if (limited) return void res.status(429).json({ error: { code: 'AI_LIMIT_REACHED', message: 'Bạn đã dùng hết lượt nhận xét AI hôm nay' }, data });
  res.json({ data });
});

export default router;
