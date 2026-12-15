import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gameManager } from '../src/game/GameManager';
import { GameService } from '../src/game/GameService';
import { GameSession, CHAT_HISTORY } from '../src/game/GameSession';
import type { Player, TimeControl } from '../src/game/GameSession';
import { MatchQueue } from '../src/game/MatchQueue';
import { den, loi, T0, trang } from './helpers';
import { ioGia } from './mocks';

vi.mock('../src/game/persist', async () => (await import('./mocks')).persistMock());
vi.mock('../src/analysis/queue', () => ({ autoAnalyze: vi.fn() }));
vi.mock('../src/engine/stockfish', () => ({ stockfish: {}, EngineError: class extends Error {} }));

const nguoi = (userId: number, elo = 1200): Player => ({ userId, username: `u${userId}`, elo });

describe('Hàng chờ ghép nhanh', () => {
  let gia: ReturnType<typeof ioGia>;
  let createMatch: ReturnType<typeof vi.fn>;
  let q: MatchQueue;

  beforeEach(() => {
    gia = ioGia();
    createMatch = vi.fn(async () => undefined);
    q = new MatchQueue(gia.io, { createMatch } as unknown as GameService);
  });

  it('người đầu tiên vào hàng chờ thì phải chờ và nhận queue:waiting', async () => {
    expect(await q.join(nguoi(10), '5+0')).toBe(false);
    expect(q.has(10)).toBe(true);
    expect(gia.of('queue:waiting')[0]).toMatchObject({ room: 'user:10', data: { timeControl: '5+0' } });
    expect(createMatch).not.toHaveBeenCalled();
  });

  it('hai người cùng bộ thời gian thì ghép ngay và cả hai ra khỏi hàng chờ', async () => {
    const a = nguoi(10);
    const b = nguoi(11);
    await q.join(a, '5+0');
    expect(await q.join(b, '5+0')).toBe(true);
    expect(createMatch).toHaveBeenCalledWith(a, b, '5+0');
    expect(q.has(10)).toBe(false);
    expect(q.has(11)).toBe(false);
  });

  it('khác bộ thời gian thì không ghép, cả hai tiếp tục chờ', async () => {
    await q.join(nguoi(10), '5+0');
    expect(await q.join(nguoi(11), '3+2')).toBe(false);
    expect(createMatch).not.toHaveBeenCalled();
    expect(q.has(10) && q.has(11)).toBe(true);
  });

  it('người thứ ba cùng bộ thời gian với một người đang chờ được ghép với đúng người đó', async () => {
    await q.join(nguoi(10), '5+0');
    await q.join(nguoi(11), '3+2');
    await q.join(nguoi(12), '3+2');
    expect(createMatch).toHaveBeenCalledTimes(1);
    expect(createMatch.mock.calls[0].slice(0, 2).map((p: Player) => p.userId)).toEqual([11, 12]);
    expect(q.has(10)).toBe(true);
  });

  it('rời hàng chờ: nhận queue:left, người đến sau không bị ghép với người đã rời', async () => {
    await q.join(nguoi(10), '5+0');
    expect(q.leave(10)).toBe(true);
    expect(gia.of('queue:left')[0]).toMatchObject({ room: 'user:10', data: { reason: 'left' } });
    expect(q.has(10)).toBe(false);
    expect(await q.join(nguoi(11), '5+0')).toBe(false);
    expect(createMatch).not.toHaveBeenCalled();
  });

  it('rời hàng chờ khi không có trong hàng chờ trả về false và không phát sự kiện', () => {
    expect(q.leave(77)).toBe(false);
    expect(gia.of('queue:left')).toHaveLength(0);
  });

  it('mất kết nối (offline) cũng rời hàng chờ với lý do offline', async () => {
    await q.join(nguoi(10), '10+0');
    q.leave(10, 'offline');
    expect(gia.of('queue:left')[0].data.reason).toBe('offline');
  });

  it('không tự ghép với chính mình: vào hàng chờ lần hai bị từ chối ALREADY_IN_QUEUE', async () => {
    await q.join(nguoi(10), '5+0');
    await expect(q.join(nguoi(10), '5+0')).rejects.toMatchObject({ code: 'ALREADY_IN_QUEUE' });
    await expect(q.join(nguoi(10), '3+2')).rejects.toMatchObject({ code: 'ALREADY_IN_QUEUE' });
    expect(createMatch).not.toHaveBeenCalled();
  });

  it('người đang có ván hoặc phòng thì không vào hàng chờ được (ALREADY_IN_GAME)', async () => {
    const s = new GameSession({ gameId: 7001, code: 'QQ1', timeControl: '5+0', rated: true, creator: nguoi(10), creatorColor: 'white' });
    gameManager.register(s);
    try {
      await expect(q.join(nguoi(10), '5+0')).rejects.toMatchObject({ code: 'ALREADY_IN_GAME' });
    } finally {
      gameManager.remove(s);
    }
  });

  it('tạo ván thất bại: lỗi được ném lại, người chờ nhận queue:left lý do error và không kẹt trong hàng chờ', async () => {
    createMatch.mockRejectedValueOnce(new Error('CSDL lỗi'));
    await q.join(nguoi(10), '5+0');
    await expect(q.join(nguoi(11), '5+0')).rejects.toThrow('CSDL lỗi');
    expect(gia.of('queue:left').some((e) => e.room === 'user:10' && e.data.reason === 'error')).toBe(true);
    expect(q.has(10)).toBe(false);
    expect(q.has(11)).toBe(false);
  });

  it('hai người cùng vào một lúc chỉ tạo đúng một ván (không ghép trùng)', async () => {
    const tc: TimeControl = '10+0';
    await q.join(nguoi(10), tc);
    const [r1, r2] = await Promise.allSettled([q.join(nguoi(11), tc), q.join(nguoi(12), tc)]);
    expect(createMatch).toHaveBeenCalledTimes(1);
    expect([r1, r2].filter((r) => r.status === 'fulfilled' && r.value === false)).toHaveLength(1); // người còn lại phải chờ
  });
});

describe('Chat trong ván', () => {
  let svc: GameService;
  let gia: ReturnType<typeof ioGia>;
  let s: GameSession;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    gia = ioGia();
    svc = new GameService(gia.io);
    s = new GameSession({ gameId: 8001, code: 'CHAT1', timeControl: '5+0', rated: true, creator: trang, creatorColor: 'white' });
    gameManager.register(s);
    s.join(den, T0);
  });

  afterEach(() => {
    gameManager.remove(s);
    vi.useRealTimers();
  });

  it('tin nhắn hợp lệ được lưu và phát chat:message tới phòng ván', () => {
    const m = svc.sendChat(trang.userId, s.gameId, 'Chào bạn!');
    expect(m).toMatchObject({ text: 'Chào bạn!', from: { id: 1, username: 'trang' } });
    expect(gia.of('chat:message')[0].room).toBe(`game:${s.gameId}`);
    expect(s.chat).toHaveLength(1);
  });

  it('tin dài đúng 200 ký tự được nhận, 201 ký tự bị từ chối VALIDATION_ERROR', () => {
    svc.sendChat(trang.userId, s.gameId, 'a'.repeat(200));
    loi(() => svc.sendChat(trang.userId, s.gameId, 'a'.repeat(201)), 'VALIDATION_ERROR');
  });

  it('tin nhắn tiếng Việt có dấu và emoji được đếm theo ký tự, không theo byte', () => {
    expect(() => svc.sendChat(trang.userId, s.gameId, 'ê'.repeat(100) + '😀'.repeat(100))).not.toThrow();
  });

  it('tin rỗng hoặc chỉ có khoảng trắng/ký tự điều khiển bị từ chối', () => {
    loi(() => svc.sendChat(trang.userId, s.gameId, '   '), 'VALIDATION_ERROR');
    loi(() => svc.sendChat(trang.userId, s.gameId, '​‮\n'), 'VALIDATION_ERROR');
  });

  it('xuống dòng đổi thành dấu cách, ký tự điều khiển và ký tự đảo chiều bị loại, cắt khoảng trắng hai đầu', () => {
    const m = svc.sendChat(trang.userId, s.gameId, '  xin\nchào‮\u0007  ');
    expect(m.text).toBe('xin chào');
  });

  it('giới hạn tần suất: tối đa 5 tin trong 10 giây, tin thứ 6 bị RATE_LIMITED', () => {
    for (let i = 0; i < 5; i++) svc.sendChat(trang.userId, s.gameId, `tin ${i}`);
    loi(() => svc.sendChat(trang.userId, s.gameId, 'tin 6'), 'RATE_LIMITED');
  });

  it('hết 10 giây thì gửi lại được', () => {
    for (let i = 0; i < 5; i++) svc.sendChat(trang.userId, s.gameId, `tin ${i}`);
    vi.setSystemTime(T0 + 10_001);
    expect(() => svc.sendChat(trang.userId, s.gameId, 'lại được rồi')).not.toThrow();
  });

  it('giới hạn tần suất tính riêng từng người', () => {
    for (let i = 0; i < 5; i++) svc.sendChat(trang.userId, s.gameId, `tin ${i}`);
    expect(() => svc.sendChat(den.userId, s.gameId, 'tôi vẫn gửi được')).not.toThrow();
  });

  it('người ngoài ván không chat được (NOT_YOUR_GAME)', () => {
    loi(() => svc.sendChat(99, s.gameId, 'xin chào'), 'NOT_YOUR_GAME');
  });

  it('phòng đang chờ chưa chat được (GAME_NOT_ACTIVE)', () => {
    const waiting = new GameSession({ gameId: 8002, code: 'CHAT2', timeControl: '5+0', rated: true, creator: nguoi(50), creatorColor: 'white' });
    gameManager.register(waiting);
    try {
      loi(() => svc.sendChat(50, waiting.gameId, 'có ai không'), 'GAME_NOT_ACTIVE');
    } finally {
      gameManager.remove(waiting);
    }
  });

  it('ván đấu máy không có chat (CHAT_DISABLED)', () => {
    const pve = GameSession.vsEngine({ gameId: 8003, timeControl: '5+0', human: nguoi(60), humanColor: 'white', level: 'easy' }, T0);
    gameManager.register(pve);
    try {
      loi(() => svc.sendChat(60, pve.gameId, 'chào máy'), 'CHAT_DISABLED');
    } finally {
      gameManager.remove(pve);
    }
  });

  it(`chỉ giữ ${CHAT_HISTORY} tin gần nhất trong bộ nhớ`, () => {
    for (let i = 0; i < CHAT_HISTORY + 10; i++) s.addChat(trang.userId, `tin ${i}`, T0 + i);
    expect(s.chat).toHaveLength(CHAT_HISTORY);
    expect(s.chat[0].text).toBe('tin 10');
  });
});
