import type { RequestHandler } from 'express';
import type { HistoryQuery } from './game.schema';
import * as gameService from './game.service';

export const history: RequestHandler = async (req, res) => {
  res.json({ data: await gameService.listHistory(req.user!.id, res.locals.query as HistoryQuery) });
};

export const detail: RequestHandler = async (req, res) => {
  const { id } = res.locals.params as { id: number };
  res.json({ data: await gameService.getGameDetail(id, req.user!) });
};
