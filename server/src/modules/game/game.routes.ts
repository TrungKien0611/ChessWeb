import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth';
import { validateParams, validateQuery } from '../../middlewares/validate';
import * as controller from './game.controller';
import { gameIdParamsSchema, historyQuerySchema } from './game.schema';

const router = Router();
router.use(requireAuth);
router.get('/', validateQuery(historyQuerySchema), controller.history);
router.get('/:id', validateParams(gameIdParamsSchema), controller.detail);

export default router;
