import type { RequestHandler } from 'express';
import * as authService from './auth.service';

export const register: RequestHandler = async (req, res) => {
  const data = await authService.register(req.body);
  res.status(201).json({ data });
};

export const login: RequestHandler = async (req, res) => {
  const data = await authService.login(req.body);
  res.json({ data });
};

export const me: RequestHandler = async (req, res) => {
  const user = await authService.getMe(req.user!.id);
  res.json({ data: { user } });
};