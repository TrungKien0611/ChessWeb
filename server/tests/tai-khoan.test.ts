import bcrypt from 'bcryptjs';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import app from '../src/app';
import { gameManager } from '../src/game/GameManager';
import { GameService } from '../src/game/GameService';
import { GameSession } from '../src/game/GameSession';
import { MatchQueue } from '../src/game/MatchQueue';
import { signToken } from '../src/utils/jwt';
import { den, trang } from './helpers';

vi.mock('../src/game/persist', async () => (await import('./mocks')).persistMock());
vi.mock('../src/analysis/queue', () => ({ autoAnalyze: vi.fn() }));
vi.mock('../src/engine/stockfish', () => ({ stockfish: {}, EngineError: class extends Error {} }));

// CSDL giả trong bộ nhớ, chỉ đủ cho các truy vấn mà đăng nhập, đổi tên và đổi mật khẩu dùng
const db = vi.hoisted(() => ({ users: [] as Record<string, any>[] }));
vi.mock('../src/utils/prisma', () => {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const match = (u: Record<string, any>, where: Record<string, any>): boolean => {
    if (where.OR) return where.OR.some((w: Record<string, any>) => match(u, w));
    if (where.id !== undefined && typeof where.id === 'object' && u.id === where.id.not) return false;
    if (typeof where.id === 'number' && u.id !== where.id) return false;
    if (where.email !== undefined && u.email !== where.email) return false;
    if (where.username?.equals !== undefined && !same(u.username, where.username.equals)) return false;
    return true;
  };
  return {
    prisma: {
      users: {
        findUnique: async ({ where }: any) => db.users.find((u) => match(u, where)) ?? null,
        findFirst: async ({ where }: any) => db.users.find((u) => match(u, where)) ?? null,
        update: async ({ where, data }: any) => Object.assign(db.users.find((u) => u.id === where.id)!, data),
      },
    },
  };
});

const MAT_KHAU = 'Rook@2026';
const taoUser = (id: number, username: string, role: 'PLAYER' | 'ADMIN' = 'PLAYER') => {
  const u = {
    id, username, email: `${username.toLowerCase()}@chess.local`, role, status: 'ACTIVE', elo: 1200, wins: 0, draws: 0, losses: 0,
    created_at: new Date(), password_hash: bcrypt.hashSync(MAT_KHAU, 4),
  };
  db.users.push(u);
  return u;
};
const tokenOf = (u: { id: number; role: string }) => signToken(u as never);

let server: Server;
let base = '';
const call = async (method: string, path: string, token: string | null, body?: unknown) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
};
const dangNhap = (email: string, password: string) => call('POST', '/api/auth/login', null, { email, password });

beforeAll(async () => {
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('Đổi tên hiển thị (PATCH /api/users/me)', () => {
  const a = taoUser(1, 'An');
  taoUser(2, 'Binh');
  const admin = taoUser(3, 'quantri', 'ADMIN');

  it('đổi tên hợp lệ thành công, trả về người dùng mới và không lộ mật khẩu', async () => {
    const r = await call('PATCH', '/api/users/me', tokenOf(a), { username: 'An_moi' });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ id: 1, username: 'An_moi', email: 'an@chess.local' });
    expect(JSON.stringify(r.body)).not.toContain('password');
    expect(db.users.find((u) => u.id === 1)!.username).toBe('An_moi');
  });

  it('tên mới được cắt khoảng trắng hai đầu', async () => {
    const r = await call('PATCH', '/api/users/me', tokenOf(a), { username: '  An_hai  ' });
    expect(r.body.data.username).toBe('An_hai');
  });

  it('tên trùng người khác bị từ chối 409, kể cả khác hoa/thường', async () => {
    for (const name of ['Binh', 'binh', 'BINH']) {
      const r = await call('PATCH', '/api/users/me', tokenOf(a), { username: name });
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('USERNAME_TAKEN');
    }
    expect(db.users.find((u) => u.id === 1)!.username).toBe('An_hai');
  });

  it('đổi chính tên mình sang chữ hoa/thường khác hoặc giữ nguyên thì được', async () => {
    expect((await call('PATCH', '/api/users/me', tokenOf(a), { username: 'AN_HAI' })).status).toBe(200);
    expect((await call('PATCH', '/api/users/me', tokenOf(a), { username: 'AN_HAI' })).status).toBe(200);
  });

  it('tên quá ngắn, quá dài hoặc có ký tự lạ bị từ chối 400', async () => {
    for (const name of ['ab', 'a'.repeat(21), 'có dấu', 'a b c', 'x!y', 'ten-gach', '']) {
      const r = await call('PATCH', '/api/users/me', tokenOf(a), { username: name });
      expect(r.status, name).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect((await call('PATCH', '/api/users/me', tokenOf(a), {})).status).toBe(400);
  });

  it('quản trị viên cũng đổi được tên của chính mình', async () => {
    const r = await call('PATCH', '/api/users/me', tokenOf(admin), { username: 'quantri2' });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ username: 'quantri2', role: 'ADMIN' });
  });

  it('không có token hoặc token sai thì 401', async () => {
    const r1 = await call('PATCH', '/api/users/me', null, { username: 'Ten_moi' });
    expect(r1.status).toBe(401);
    expect(r1.body.error.code).toBe('UNAUTHORIZED');
    const r2 = await call('PATCH', '/api/users/me', 'token.sai.hoan.toan', { username: 'Ten_moi' });
    expect(r2.status).toBe(401);
    expect(r2.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('Đổi mật khẩu (POST /api/users/me/password)', () => {
  const log = { lines: [] as string[] };

  it('đổi đúng: đăng nhập được bằng mật khẩu mới, mật khẩu cũ không còn dùng được, mật khẩu được băm bcrypt', async () => {
    const u = taoUser(10, 'Chau');
    const r = await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: MAT_KHAU, newPassword: 'MatKhauMoi#99' });
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual({ changed: true });
    expect(u.password_hash).not.toContain('MatKhauMoi#99');
    expect(u.password_hash.startsWith('$2')).toBe(true);
    expect((await dangNhap('chau@chess.local', 'MatKhauMoi#99')).status).toBe(200);
    const cu = await dangNhap('chau@chess.local', MAT_KHAU);
    expect(cu.status).toBe(401);
    expect(cu.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('sai mật khẩu hiện tại bị từ chối 400 và mật khẩu không đổi', async () => {
    const u = taoUser(11, 'Dung');
    const truoc = u.password_hash;
    const r = await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: 'sai-mat-khau', newPassword: 'MatKhauMoi#99' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('WRONG_CURRENT_PASSWORD');
    expect(u.password_hash).toBe(truoc);
  });

  it('mật khẩu mới trùng mật khẩu cũ, quá ngắn hoặc thiếu thì bị từ chối', async () => {
    const u = taoUser(12, 'Em');
    const same = await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: MAT_KHAU, newPassword: MAT_KHAU });
    expect(same.status).toBe(400);
    expect(same.body.error.code).toBe('SAME_PASSWORD');
    const ngan = await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: MAT_KHAU, newPassword: 'ngan' });
    expect(ngan.status).toBe(400);
    expect(ngan.body.error.code).toBe('VALIDATION_ERROR');
    const thieu = await call('POST', '/api/users/me/password', tokenOf(u), { newPassword: 'MatKhauMoi#99' });
    expect(thieu.status).toBe(400);
    expect((await dangNhap('em@chess.local', MAT_KHAU)).status).toBe(200); // vẫn dùng mật khẩu cũ
  });

  it('quản trị viên cũng đổi được mật khẩu của chính mình', async () => {
    const u = taoUser(13, 'Admin2', 'ADMIN');
    const r = await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: MAT_KHAU, newPassword: 'QuanTri#2026' });
    expect(r.status).toBe(200);
    expect((await dangNhap('admin2@chess.local', 'QuanTri#2026')).status).toBe(200);
  });

  it('không có token thì 401', async () => {
    const r = await call('POST', '/api/users/me/password', null, { currentPassword: MAT_KHAU, newPassword: 'MatKhauMoi#99' });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('UNAUTHORIZED');
  });

  it('quá 5 lần trong 1 phút thì 429, người dùng khác không bị ảnh hưởng', async () => {
    const u = taoUser(14, 'Giang');
    const khac = taoUser(15, 'Hoa');
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: 'sai', newPassword: 'MatKhauMoi#99' })).status);
    expect(codes).toEqual([400, 400, 400, 400, 400, 429]);
    const r = await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: MAT_KHAU, newPassword: 'MatKhauMoi#99' });
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect((await call('POST', '/api/users/me/password', tokenOf(khac), { currentPassword: MAT_KHAU, newPassword: 'MatKhauMoi#99' })).status).toBe(200);
  });

  it('mật khẩu không bao giờ xuất hiện trong log của máy chủ', async () => {
    const spies = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void log.lines.push(a.map(String).join(' '))));
    const u = taoUser(16, 'Khanh');
    await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: 'MatKhauSaiBiMat', newPassword: 'MatKhauMoiBiMat' });
    await call('POST', '/api/users/me/password', tokenOf(u), { currentPassword: MAT_KHAU, newPassword: 'MatKhauMoiBiMat' });
    spies.forEach((s) => s.mockRestore());
    expect(log.lines.join('\n')).not.toMatch(/MatKhauSaiBiMat|MatKhauMoiBiMat|Rook@2026/);
  });
});

describe('Đổi tên khi đang có ván hoặc đang chờ ghép', () => {
  it('ván đang chơi, phòng chờ và hàng chờ dùng tên mới; hai người chơi nhận lại game:state', async () => {
    const emitted: { room: string; event: string; data: any }[] = [];
    const user = { id: 1, username: 'trang' };
    const io = {
      in: () => ({ fetchSockets: async () => [{ data: { user } }] }),
      to: (room: string) => ({ emit: (event: string, data: unknown) => void emitted.push({ room, event, data }) }),
    };
    const svc = new GameService(io as never);
    const s = new GameSession({ gameId: 9101, code: 'REN001', timeControl: '5+0', rated: true, creator: { ...trang }, creatorColor: 'white' });
    gameManager.register(s);
    s.join({ ...den }, Date.now());
    try {
      await svc.renameUser(1, 'ten_moi');
      expect(user.username).toBe('ten_moi'); // socket đang mở: ván/phòng tạo sau dùng tên mới
      expect(s.players.white!.username).toBe('ten_moi');
      expect(s.players.black!.username).toBe(den.username); // người kia không đổi
      const states = emitted.filter((e) => e.event === 'game:state');
      expect(states.map((e) => e.room).sort()).toEqual(['user:1', 'user:2']);
      expect(states[0].data.players.white.username).toBe('ten_moi');
    } finally {
      gameManager.remove(s);
    }
  });

  it('người đang chờ ghép nhanh được đổi tên trong hàng chờ', async () => {
    const queue = new MatchQueue({ to: () => ({ emit: () => undefined }) } as never, { createMatch: vi.fn() } as never);
    await queue.join({ userId: 40, username: 'cu', elo: 1200 }, '5+0');
    queue.rename(40, 'moi');
    const createMatch = vi.fn();
    const q2 = queue as unknown as { games: { createMatch: typeof createMatch } };
    q2.games.createMatch = createMatch;
    await queue.join({ userId: 41, username: 'khac', elo: 1200 }, '5+0');
    expect(createMatch.mock.calls[0][0].username).toBe('moi');
  });
});
