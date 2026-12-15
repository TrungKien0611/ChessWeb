import { expect } from 'vitest';
import { GameSession } from '../src/game/GameSession';
import type { Color, Player, TimeControl } from '../src/game/GameSession';

export const T0 = 1_000_000; // giờ server giả lập lúc ván bắt đầu
export const trang: Player = { userId: 1, username: 'trang', elo: 1200 };
export const den: Player = { userId: 2, username: 'den', elo: 1200 };
export const nguoiNgoai: Player = { userId: 99, username: 'ngoai', elo: 1200 };

let nextId = 1;
/** Ván đã bắt đầu (ACTIVE) giữa `trang` (userId 1) và `den` (userId 2); đồng hồ chạy từ T0. */
export function vanMoi(opts: { fen?: string; timeControl?: TimeControl; rated?: boolean } = {}): GameSession {
  const s = new GameSession({
    gameId: nextId++,
    code: `T${nextId}`,
    timeControl: opts.timeControl ?? '3+2',
    rated: opts.rated ?? true,
    creator: trang,
    creatorColor: 'white',
    startFen: opts.fen,
  });
  s.join(den, T0);
  return s;
}

const MOVE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;
/** Đi lần lượt các nước (UCI, ví dụ 'e2e4') xen kẽ trắng/đen, mỗi nước cách nhau `stepMs`. Trả về giờ của nước cuối. */
export function di(s: GameSession, ucis: string[], stepMs = 1000, start = T0): number {
  let now = start;
  for (const uci of ucis) {
    const m = MOVE.exec(uci)!;
    now += stepMs;
    s.playMove(s.turn === 'w' ? trang.userId : den.userId, { from: m[1], to: m[2], promotion: m[3] as 'q' | undefined }, now);
  }
  return now;
}

export const idCua = (c: Color) => (c === 'white' ? trang.userId : den.userId);

/** Kỳ vọng hàm ném GameError với đúng mã lỗi. */
export function loi(fn: () => unknown, code: string) {
  expect(fn).toThrowError(expect.objectContaining({ name: 'GameError', code }));
}
