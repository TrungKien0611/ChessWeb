import http from 'http';
import app from './app';
import { env } from './config/env';
import { initSocket } from './realtime/socket';
import { prisma } from './utils/prisma';

const server = http.createServer(app);
initSocket(server);

server.listen(env.PORT, () => {
  console.log(`Server chạy tại http://localhost:${env.PORT}`);
});

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});