import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gameManager } from '../src/game/GameManager';
import { GameService } from '../src/game/GameService';
import type { GameSession } from '../src/game/GameSession';
import { den, di, loi, nguoiNgoai, T0, trang, vanMoi } from './helpers';
import { ioGia } from './mocks';

vi.mock('../src/game/persist', async () => (await import('./mocks')).persistMock());
vi.mock('../src/analysis/queue', () => ({ autoAnalyze: vi.fn() }));
vi.mock('../src/engine/stockfish', () => ({ stockfish: {}, EngineError: class extends Error {} }));

describe('Đầu hàng', () => {
  it('Trắng đầu hàng thì Đen thắng (0-1, lý do resign)', () => {
    const s = vanMoi();
    expect(s.resign(trang.userId, T0 + 2000)).toEqual({ result: '0-1', reason: 'resign', winner: 'black' });
    expect(s.status).toBe('FINISHED');
  });

  it('Đen đầu hàng thì Trắng thắng (1-0)', () => {
    const s = vanMoi();
    expect(s.resign(den.userId, T0 + 2000)).toEqual({ result: '1-0', reason: 'resign', winner: 'white' });
  });

  it('được đầu hàng cả khi chưa đến lượt mình', () => {
    const s = vanMoi();
    expect(s.resign(den.userId, T0 + 500).winner).toBe('white');
  });

  it('người ngoài không thể đầu hàng thay (NOT_YOUR_GAME)', () => {
    const s = vanMoi();
    loi(() => s.resign(nguoiNgoai.userId, T0 + 1000), 'NOT_YOUR_GAME');
    expect(s.status).toBe('ACTIVE');
  });

  it('đã kết thúc rồi thì không đầu hàng được nữa (GAME_NOT_ACTIVE), kết quả cũ giữ nguyên', () => {
    const s = vanMoi();
    s.resign(trang.userId, T0 + 1000);
    loi(() => s.resign(den.userId, T0 + 2000), 'GAME_NOT_ACTIVE');
    expect(s.end?.winner).toBe('black');
  });
});

describe('Xin hòa, chấp nhận, từ chối', () => {
  it('Trắng xin hòa, Đen chấp nhận: hòa theo thỏa thuận', () => {
    const s = vanMoi();
    expect(s.offerDraw(trang.userId)).toBe('white');
    expect(s.drawOfferBy).toBe('white');
    expect(s.acceptDraw(den.userId, T0 + 3000)).toEqual({ result: '1/2-1/2', reason: 'agreement', winner: null });
    expect(s.drawOfferBy).toBeNull();
  });

  it('Đen từ chối thì lời xin hòa biến mất và ván tiếp tục', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    expect(s.declineDraw(den.userId)).toBe('black');
    expect(s.drawOfferBy).toBeNull();
    expect(s.status).toBe('ACTIVE');
  });

  it('không tự chấp nhận hoặc từ chối lời xin hòa của chính mình (NO_DRAW_OFFER)', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    loi(() => s.acceptDraw(trang.userId, T0 + 1000), 'NO_DRAW_OFFER');
    loi(() => s.declineDraw(trang.userId), 'NO_DRAW_OFFER');
    expect(s.drawOfferBy).toBe('white');
  });

  it('chấp nhận khi chưa ai xin hòa bị từ chối (NO_DRAW_OFFER)', () => {
    const s = vanMoi();
    loi(() => s.acceptDraw(den.userId, T0 + 1000), 'NO_DRAW_OFFER');
  });

  it('đang có lời xin hòa chưa trả lời thì bên kia cũng không xin thêm (DRAW_PENDING)', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    loi(() => s.offerDraw(den.userId), 'DRAW_PENDING');
    loi(() => s.offerDraw(trang.userId), 'DRAW_PENDING');
  });

  it('bị từ chối rồi không xin lại ngay ở cùng thế cờ (DRAW_OFFER_LIMIT)', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    s.declineDraw(den.userId);
    loi(() => s.offerDraw(trang.userId), 'DRAW_OFFER_LIMIT');
  });

  it('hạn mức tính riêng từng bên: bên kia vẫn xin được', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    s.declineDraw(den.userId);
    expect(s.offerDraw(den.userId)).toBe('black');
  });

  it('sau khi đi thêm nước thì được xin hòa lại', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    s.declineDraw(den.userId);
    di(s, ['e2e4', 'e7e5']);
    expect(s.offerDraw(trang.userId)).toBe('white');
  });

  it('lời xin hòa tự hủy khi có nước đi', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    s.playMove(trang.userId, { from: 'e2', to: 'e4' }, T0 + 1000);
    expect(s.drawOfferBy).toBeNull();
    loi(() => s.acceptDraw(den.userId, T0 + 2000), 'NO_DRAW_OFFER');
  });

  it('người ngoài không xin hòa được (NOT_YOUR_GAME), ván đã xong không xin hòa được (GAME_NOT_ACTIVE)', () => {
    const s = vanMoi();
    loi(() => s.offerDraw(nguoiNgoai.userId), 'NOT_YOUR_GAME');
    s.resign(trang.userId, T0 + 1000);
    loi(() => s.offerDraw(den.userId), 'GAME_NOT_ACTIVE');
  });

  it('kết thúc ván thì lời xin hòa đang chờ bị xóa', () => {
    const s = vanMoi();
    s.offerDraw(trang.userId);
    s.resign(den.userId, T0 + 1000);
    expect(s.drawOfferBy).toBeNull();
  });
});

describe('Xin hòa qua GameService', () => {
  let svc: GameService;
  let gia: ReturnType<typeof ioGia>;
  let session: GameSession;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    gia = ioGia();
    svc = new GameService(gia.io);
    session = await svc.createRoom({ userId: 1, username: 'trang', elo: 1200 }, { timeControl: '5+0', color: 'white', rated: true });
    await svc.joinRoom(session.code, { userId: 2, username: 'den', elo: 1200 });
  });

  afterEach(() => {
    gameManager.remove(session);
    vi.useRealTimers();
  });

  it('xin hòa phát game:draw_offered; có nước đi thì phát game:draw_cancelled', async () => {
    await svc.offerDraw(1, session.gameId);
    expect(gia.of('game:draw_offered')[0].data).toMatchObject({ gameId: session.gameId, by: 'white' });
    await svc.move(1, session.gameId, { from: 'e2', to: 'e4' });
    expect(gia.of('game:draw_cancelled')).toHaveLength(1);
    expect(session.drawOfferBy).toBeNull();
  });

  it('chấp nhận hòa kết thúc ván và phát game:over lý do agreement', async () => {
    await svc.offerDraw(1, session.gameId);
    await svc.acceptDraw(2, session.gameId);
    expect(gia.of('game:over')[0].data).toMatchObject({ result: '1/2-1/2', reason: 'agreement', winner: null });
  });

  it('từ chối hòa phát game:draw_declined', async () => {
    await svc.offerDraw(1, session.gameId);
    await svc.declineDraw(2, session.gameId);
    expect(gia.of('game:draw_declined')[0].data).toMatchObject({ by: 'black' });
  });

  it('đầu hàng qua service phát game:over lý do resign và không còn nhận nước đi', async () => {
    await svc.resign(2, session.gameId);
    expect(gia.of('game:over')[0].data).toMatchObject({ result: '1-0', reason: 'resign', winner: 'white' });
    await expect(svc.move(1, session.gameId, { from: 'e2', to: 'e4' })).rejects.toMatchObject({ code: 'GAME_NOT_ACTIVE' });
  });
});
