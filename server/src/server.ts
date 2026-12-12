import http from 'http';
import app from './app';
import { env } from './config/env';
import { abortOrphans } from './game/persist';
import { initSocket } from './realtime/socket';
import { prisma } from './utils/prisma';

const server = http.createServer(app);
initSocket(server);

async function main() {
  // Chưa khôi phục được ván dang dở sau khi khởi động lại, nên đóng các ván treo từ lần chạy trước
  const orphans = await abortOrphans();
  if (orphans > 0) console.log(`Đã đóng ${orphans} ván treo từ lần chạy trước`);
  server.listen(env.PORT, () => {
    console.log(`Server chạy tại http://localhost:${env.PORT}`);
  });
}

main().catch((err) => {
  console.error('Không khởi động được server:', err);
  process.exit(1);
});

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
