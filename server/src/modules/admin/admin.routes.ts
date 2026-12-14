import type { RequestHandler } from 'express';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth';
import { requireRole } from '../../middlewares/requireRole';
import { validate, validateParams, validateQuery } from '../../middlewares/validate';
import { auditQuerySchema, cancelBodySchema, gamesQuerySchema, idParamSchema, lockBodySchema, unlockBodySchema, usersQuerySchema } from './admin.schema';
import type { AuditQuery, GamesQuery, UsersQuery } from './admin.schema';
import { cancelGame, getStats, listAuditLogs, listGames, listUsers, lockUser, resetPassword, unlockUser } from './admin.service';

const ctx = (req: Parameters<RequestHandler>[0]) => ({ admin: req.user!, ip: req.ip });
const idOf = (res: Parameters<RequestHandler>[1]) => (res.locals.params as { id: number }).id;

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

router.get('/users', validateQuery(usersQuerySchema), async (_req, res) => {
  res.json({ data: await listUsers(res.locals.query as UsersQuery) });
});
router.post('/users/:id/lock', validateParams(idParamSchema), validate(lockBodySchema), async (req, res) => {
  res.json({ data: await lockUser(ctx(req), idOf(res), req.body.reason) });
});
router.post('/users/:id/unlock', validateParams(idParamSchema), validate(unlockBodySchema), async (req, res) => {
  res.json({ data: await unlockUser(ctx(req), idOf(res), req.body.reason) });
});
router.post('/users/:id/reset-password', validateParams(idParamSchema), async (req, res) => {
  res.json({ data: await resetPassword(ctx(req), idOf(res)) });
});

router.get('/games', validateQuery(gamesQuerySchema), async (_req, res) => {
  res.json({ data: await listGames(res.locals.query as GamesQuery) });
});
router.post('/games/:id/cancel', validateParams(idParamSchema), validate(cancelBodySchema), async (req, res) => {
  res.json({ data: await cancelGame(ctx(req), idOf(res), req.body.reason) });
});

router.get('/stats', async (_req, res) => {
  res.json({ data: await getStats() });
});
router.get('/audit-logs', validateQuery(auditQuerySchema), async (_req, res) => {
  res.json({ data: await listAuditLogs(res.locals.query as AuditQuery) });
});

export default router;
