import http from 'http';
import app from './app';
import { env } from './config/env';
import { resumeAnalyses } from './analysis/queue';
import { abortOrphans } from './game/persist';
import { initSocket } from './realtime/socket';
import { prisma } from './utils/prisma';

const server = http.createServer(app);
const { service } = initSocket(server);

async function main() {
  // Phòng chờ của lần chạy trước không còn ai giữ nên đóng; ván đang chơi được nạp lại từ CSDL
  const orphans = await abortOrphans();
  if (orphans > 0) console.log(`Đã đóng ${orphans} phòng chờ từ lần chạy trước`);
  const restored = await service.restoreActive();
  if (restored > 0) console.log(`Đã khôi phục ${restored} ván đang chơi`);
  const resumed = await resumeAnalyses();
  if (resumed > 0) console.log(`Chạy tiếp ${resumed} bản phân tích dở dang`);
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
