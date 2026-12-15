import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gameManager } from '../src/game/GameManager';
import { GameService } from '../src/game/GameService';
import type { GameSession } from '../src/game/GameSession';
import * as persist from '../src/game/persist';
import { den, di, loi, T0, trang, vanMoi } from './helpers';
import { ioGia } from './mocks';

vi.mock('../src/game/persist', async () => (await import('./mocks')).persistMock());
vi.mock('../src/analysis/queue', () => ({ autoAnalyze: vi.fn() }));
vi.mock('../src/engine/stockfish', () => ({ stockfish: {}, EngineError: class extends Error {} }));

describe('Đồng hồ cờ (tính toán trong GameSession)', () => {
  it('nước đầu của Trắng trừ đúng thời gian đã dùng và cộng giây thưởng (3+2)', () => {
    const s = vanMoi();
    const out = s.playMove(trang.userId, { from: 'e2', to: 'e4' }, T0 + 5000);
    expect(out.timeSpentMs).toBe(5000);
    expect(out.clockAfterMs).toBe(180_000 - 5000 + 2000);
    expect(out.clocks).toEqual({ white: 177_000, black: 180_000 });
  });

  it('chỉ bên đang đi bị trừ giờ, bên kia giữ nguyên', () => {
    const s = vanMoi();
    s.playMove(trang.userId, { from: 'e2', to: 'e4' }, T0 + 5000);
    expect(s.clocks(T0 + 8000)).toEqual({ white: 177_000, black: 177_000 });
    expect(s.remaining('white', T0 + 20_000)).toBe(177_000);
    expect(s.remaining('black', T0 + 20_000)).toBe(165_000);
  });

  it('giây thưởng được cộng sau mỗi nước của cả hai bên', () => {
    const s = vanMoi();
    di(s, ['e2e4', 'e7e5'], 1000); // mỗi nước 1 giây
    expect(s.storedClocks).toEqual({ white: 181_000, black: 181_000 });
  });

  it('đồng hồ bên đi trước chạy ngay từ lúc ván bắt đầu', () => {
    const s = vanMoi();
    expect(s.remaining('white', T0 + 10_000)).toBe(170_000);
    expect(s.remaining('black', T0 + 10_000)).toBe(180_000);
  });

  it('thời gian còn lại không bao giờ âm và isFlagged báo hết giờ', () => {
    const s = vanMoi();
    expect(s.isFlagged(T0 + 179_999)).toBe(false);
    expect(s.isFlagged(T0 + 180_000)).toBe(true);
    expect(s.remaining('white', T0 + 999_999)).toBe(0);
  });

  it('hết giờ: bên hết giờ thua, đối thủ thắng, thời gian về 0', () => {
    const s = vanMoi();
    const end = s.timeout(T0 + 181_000);
    expect(end).toEqual({ result: '0-1', reason: 'timeout', winner: 'black' });
    expect(s.status).toBe('FINISHED');
    expect(s.storedClocks.white).toBe(0);
  });

  it('hết giờ nhưng đối thủ chỉ còn vua + một mã: hòa', () => {
    const s = vanMoi({ fen: '4k3/8/8/8/8/8/8/1n2K1N1 w - - 0 1' });
    expect(s.timeout(T0 + 181_000)).toEqual({ result: '1/2-1/2', reason: 'timeout', winner: null });
  });

  it('hết giờ nhưng đối thủ chỉ còn vua: hòa', () => {
    const s = vanMoi({ fen: '4k3/8/8/8/8/8/8/4K1N1 w - - 0 1' });
    expect(s.timeout(T0 + 181_000).winner).toBeNull();
  });

  it('hết giờ khi đối thủ còn một tốt hoặc hai quân nhẹ: đối thủ thắng', () => {
    expect(vanMoi({ fen: '4k3/p7/8/8/8/8/8/4K3 w - - 0 1' }).timeout(T0 + 181_000).winner).toBe('black');
    expect(vanMoi({ fen: '4k3/8/8/8/8/8/8/1nb1K3 w - - 0 1' }).timeout(T0 + 181_000).winner).toBe('black');
  });

  it('đồng hồ dừng khi ván kết thúc (đầu hàng): giá trị không đổi theo thời gian sau đó', () => {
    const s = vanMoi();
    s.resign(trang.userId, T0 + 4000);
    expect(s.turnStartedAt).toBeNull();
    expect(s.clocks(T0 + 4000)).toEqual({ white: 176_000, black: 180_000 });
    expect(s.clocks(T0 + 999_999)).toEqual({ white: 176_000, black: 180_000 });
  });

  it('đồng hồ dừng khi chiếu hết', () => {
    const s = vanMoi();
    const last = di(s, ['f2f3', 'e7e5', 'g2g4', 'd8h4'], 1000);
    const at = s.clocks(last);
    expect(s.clocks(last + 60_000)).toEqual(at);
  });

  it('không tin thời gian do client gửi: các trường thời gian thêm vào bị bỏ qua', () => {
    const s = vanMoi();
    const hack = { from: 'e2', to: 'e4', time: 1, now: 1, timeSpentMs: 0, clockMs: 999_999_999, clocks: { white: 999_999 } };
    const out = s.playMove(trang.userId, hack, T0 + 7000);
    expect(out.timeSpentMs).toBe(7000);
    expect(s.storedClocks.white).toBe(180_000 - 7000 + 2000);
  });

  it('nước đi tới sau hạn vẫn không cho đồng hồ âm', () => {
    const s = vanMoi({ timeControl: '0.1+0' });
    s.playMove(trang.userId, { from: 'e2', to: 'e4' }, T0 + 60_000);
    expect(s.storedClocks.white).toBe(0);
  });

  it('hết giờ khi ván chưa bắt đầu hoặc đã xong bị từ chối', () => {
    const s = vanMoi();
    s.resign(trang.userId, T0 + 1000);
    loi(() => s.timeout(T0 + 999_999), 'GAME_NOT_ACTIVE');
    expect(den.userId).toBe(2);
  });
});

describe('Hẹn giờ hết giờ của GameService (đồng hồ giả)', () => {
  const players = { trang, den };
  let svc: GameService;
  let gia: ReturnType<typeof ioGia>;
  let session: GameSession;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    vi.clearAllMocks();
    gia = ioGia();
    svc = new GameService(gia.io);
    session = await svc.createRoom({ userId: 1, username: 'trang', elo: 1200 }, { timeControl: '0.1+0', color: 'white', rated: true });
    await svc.joinRoom(session.code, { userId: 2, username: 'den', elo: 1200 });
  });

  afterEach(() => {
    gameManager.remove(session);
    vi.useRealTimers();
  });

  it('hết giờ đúng hạn thì ván kết thúc, đối thủ thắng và game:over được phát', async () => {
    await vi.advanceTimersByTimeAsync(5999);
    expect(session.status).toBe('ACTIVE');
    await vi.advanceTimersByTimeAsync(2);
    expect(session.status).toBe('FINISHED');
    expect(session.end).toEqual({ result: '0-1', reason: 'timeout', winner: 'black' });
    const over = gia.of('game:over');
    expect(over).toHaveLength(1);
    expect(over[0].data).toMatchObject({ gameId: session.gameId, reason: 'timeout', winner: 'black' });
    expect(persist.saveEnd).toHaveBeenCalledTimes(1);
  });

  it('có nước đi thì hẹn giờ cũ bị hủy, hẹn giờ mới tính theo đồng hồ của bên còn lại', async () => {
    await vi.advanceTimersByTimeAsync(2000);
    await svc.move(players.trang.userId, session.gameId, { from: 'e2', to: 'e4' });
    await vi.advanceTimersByTimeAsync(4500); // t = 6,5 s: hẹn giờ cũ của Trắng (6 s) không được nổ
    expect(session.status).toBe('ACTIVE');
    expect(gia.of('game:over')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1600); // t = 8,1 s: Đen hết 6 s tính từ lúc 2 s
    expect(session.end).toEqual({ result: '1-0', reason: 'timeout', winner: 'white' });
    expect(gia.of('game:over')).toHaveLength(1);
  });

  it('khi ván kết thúc bằng nước đi (chiếu hết) thì hẹn giờ bị hủy, không phát game:over lần hai', async () => {
    const ids = [1, 2, 1, 2];
    const moves = [
      { from: 'f2', to: 'f3' },
      { from: 'e7', to: 'e5' },
      { from: 'g2', to: 'g4' },
      { from: 'd8', to: 'h4' },
    ];
    for (let i = 0; i < 4; i++) await svc.move(ids[i], session.gameId, moves[i]);
    expect(session.end?.reason).toBe('checkmate');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(gia.of('game:over')).toHaveLength(1);
    expect(persist.saveEnd).not.toHaveBeenCalled(); // kết thúc đã được ghi cùng nước đi (saveMove)
  });

  it('nước đi đến sau khi đã hết giờ nhưng hẹn giờ chưa nổ: xử thua rồi từ chối nước đi', async () => {
    vi.setSystemTime(T0 + 7000); // không chạy hẹn giờ, chỉ để thời gian trôi
    await expect(svc.move(1, session.gameId, { from: 'e2', to: 'e4' })).rejects.toMatchObject({ code: 'GAME_NOT_ACTIVE' });
    expect(session.end).toMatchObject({ reason: 'timeout', winner: 'black' });
    expect(session.moves).toHaveLength(0);
  });
});
