import type { Server } from 'socket.io';
import type { GameService } from '../game/GameService';
import type { MatchQueue } from '../game/MatchQueue';

/** Các đối tượng realtime dùng chung, được initSocket gán khi server khởi động (module admin cần để ngắt socket, hủy ván...). */
export const realtime: { io?: Server; service?: GameService; queue?: MatchQueue } = {};

export const getRealtime = () => {
  const { io, service, queue } = realtime;
  if (!io || !service || !queue) throw new Error('Realtime chưa khởi tạo');
  return { io, service, queue };
};
