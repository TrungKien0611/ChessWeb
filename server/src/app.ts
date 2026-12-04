import cors from 'cors';
import express from 'express';
import { env } from './config/env';
import { errorHandler, notFound } from './middlewares/errorHandler';
import authRoutes from './modules/auth/auth.routes';

const app = express();

app.use(cors({ origin: env.CLIENT_URL }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ data: { status: 'ok' } });
});
app.use('/api/auth', authRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;