import { vi } from 'vitest';
import type { Server } from 'socket.io';

/** Thay thế tầng CSDL (persist) bằng hàm giả để test GameService không cần PostgreSQL. */
export const persistMock = () => {
  let id = 1000;
  return {
    insertWaitingGame: vi.fn(async () => ({ id: ++id })),
    insertEngineGame: vi.fn(async () => ({ id: ++id })),
    markStarted: vi.fn(async () => undefined),
    saveMove: vi.fn(async () => null),
    saveEnd: vi.fn(async () => null),
    abortGame: vi.fn(async () => undefined),
    abortWaitingGame: vi.fn(async () => undefined),
    loadActiveGames: vi.fn(async () => []),
  };
};

export interface Emitted {
  room: string;
  event: string;
  data: any;
}

/** Socket.IO giả: ghi lại mọi sự kiện đã phát để kiểm tra. */
export function ioGia() {
  const emitted: Emitted[] = [];
  const io = {
    to: (room: string) => ({ emit: (event: string, data: unknown) => void emitted.push({ room, event, data }) }),
    in: () => ({ socketsJoin: async () => undefined, fetchSockets: async () => [] }),
  } as unknown as Server;
  const of = (event: string) => emitted.filter((e) => e.event === event);
  return { io, emitted, of };
}
