// Kiểm thử API admin: phân quyền, khóa/mở khóa (ngắt socket, xử ván), reset mật khẩu, hủy ván, audit log, thống kê.
// Cần server đang chạy. Tự tạo người dùng tạm (và xóa khi xong), không cần seed.
// Chạy: npm run test:admin
import '../src/config/env';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { prisma } from '../src/utils/prisma';

const API = process.env.API_URL ?? 'http://localhost:4000';
const PASSWORD = 'Rook@2026';

let total = 0;
let failed = 0;
const check = (ok: boolean, label: string, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  -> ${detail}` : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Ack = { ok: boolean; data?: any; error?: { code: string; message: string } };
type Res = { status: number; body: any };
type Player = { id: number; name: string; token: string; socket?: Socket; events: { name: string; data: any }[] };

async function call(method: string, path: string, token?: string, body?: unknown): Promise<Res> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const stamp = Date.now() % 1_000_000;
const created: number[] = [];
async function newUser(tag: string, role: 'PLAYER' | 'ADMIN' = 'PLAYER'): Promise<Player> {
  const name = `adm_${tag}_${stamp}`;
  const r = await call('POST', '/api/auth/register', undefined, { username: name, email: `${name}@chess.local`, password: PASSWORD });
  if (r.status !== 201) throw new Error(`Đăng ký ${name} thất bại: ${JSON.stringify(r.body)}`);
  const id = r.body.data.user.id as number;
  created.push(id);
  if (role === 'ADMIN') await prisma.users.update({ where: { id }, data: { role: 'ADMIN' } });
  return { id, name, token: r.body.data.token, events: [] };
}

async function connect(p: Player): Promise<void> {
  const socket = io(API, { auth: { token: p.token }, reconnection: false, transports: ['websocket'] });
  for (const ev of ['game:over', 'disconnect']) socket.on(ev, (data?: any) => p.events.push({ name: ev, data }));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (e) => reject(new Error(`${p.name}: ${e.message}`)));
  });
  p.socket = socket;
}
const emit = (p: Player, event: string, payload?: unknown): Promise<Ack> =>
  new Promise((resolve) => p.socket!.timeout(3000).emit(event, payload, (err: Error | null, ack: Ack) => resolve(err ? { ok: false, error: { code: 'TIMEOUT', message: 'không có ack' } } : ack)));
const lastOf = (p: Player, name: string) => [...p.events].reverse().find((e) => e.name === name);

async function newGame(white: Player, black: Player, rated: boolean): Promise<number> {
  const c = await emit(white, 'room:create', { timeControl: '3+2', color: 'white', rated });
  const j = await emit(black, 'room:join', { code: c.data?.code });
  if (!c.ok || !j.ok) throw new Error(`Không tạo được ván: ${JSON.stringify([c, j])}`);
  return c.data.gameId;
}
const eloOf = async (id: number) => (await prisma.users.findUniqueOrThrow({ where: { id } })).elo;
const sockets: Socket[] = [];

async function main() {
  const adm = await newUser('admin', 'ADMIN');
  const adm2 = await newUser('admin2', 'ADMIN');
  const a = await newUser('a');
  const b = await newUser('b');
  const c = await newUser('c');
  const d = await newUser('d');
  const auditBefore = await prisma.audit_logs.count({ where: { user_id: adm.id } });

  console.log('--- Phân quyền');
  check((await call('GET', '/api/admin/users')).status === 401, 'không token -> 401');
  for (const [m, p] of [['GET', '/api/admin/users'], ['GET', '/api/admin/games'], ['GET', '/api/admin/stats'], ['GET', '/api/admin/audit-logs'], ['POST', `/api/admin/users/${b.id}/lock`], ['POST', `/api/admin/games/1/cancel`]] as const) {
    const r = await call(m, p, a.token, m === 'POST' ? { reason: 'x' } : undefined);
    check(r.status === 403 && r.body.error?.code === 'FORBIDDEN', `player ${m} ${p.replace(/\d+/, ':id')} -> 403`);
  }

  console.log('\n--- Danh sách người dùng');
  const ul = await call('GET', `/api/admin/users?q=adm_a_${stamp}`, adm.token);
  check(ul.status === 200 && ul.body.data.total === 1 && ul.body.data.items[0].id === a.id, 'tìm theo username', JSON.stringify(ul.body).slice(0, 80));
  check(!JSON.stringify(ul.body).includes('password'), 'không trả về password_hash');
  const row = ul.body.data.items[0];
  check(row.role === 'PLAYER' && row.status === 'ACTIVE' && row.elo === 1200 && row.gamesCount === 0 && !!row.createdAt && row.email === `adm_a_${stamp}@chess.local`, 'đủ trường: role/status/elo/gamesCount/createdAt/email');
  const byMail = await call('GET', `/api/admin/users?q=ADM_B_${stamp}@chess`, adm.token);
  check(byMail.body.data.total === 1 && byMail.body.data.items[0].id === b.id, 'tìm theo email (không phân biệt hoa thường)');
  const admins = await call('GET', `/api/admin/users?role=ADMIN&q=_${stamp}`, adm.token);
  check(admins.body.data.total === 2, 'lọc role=ADMIN', String(admins.body.data.total));
  const pg = await call('GET', `/api/admin/users?q=_${stamp}&limit=2&page=2`, adm.token);
  check(pg.body.data.items.length === 2 && pg.body.data.total === 6 && pg.body.data.totalPages === 3, 'phân trang limit=2 page=2', JSON.stringify([pg.body.data.items.length, pg.body.data.total, pg.body.data.totalPages]));
  check((await call('GET', '/api/admin/users?limit=500', adm.token)).status === 400, 'limit quá lớn -> 400');
  check((await call('GET', '/api/admin/users?status=BANNED', adm.token)).status === 400, 'status sai -> 400');

  console.log('\n--- Khóa người dùng');
  await connect(a);
  await connect(b);
  const gid = await newGame(a, b, true);
  const eloA = await eloOf(a.id);
  const eloB = await eloOf(b.id);
  check((await call('POST', `/api/admin/users/${adm.id}/lock`, adm.token, { reason: 'thử' })).status === 400, 'admin không tự khóa mình -> 400');
  const lockAdm2 = await call('POST', `/api/admin/users/${adm2.id}/lock`, adm.token, { reason: 'thử' });
  check(lockAdm2.status === 403 && lockAdm2.body.error.code === 'CANNOT_TARGET_ADMIN', 'không khóa admin khác -> 403');
  check((await call('POST', `/api/admin/users/${adm2.id}/reset-password`, adm.token)).status === 403, 'không reset mật khẩu admin khác -> 403');
  check((await call('POST', '/api/admin/users/99999999/lock', adm.token, { reason: 'x' })).status === 404, 'user không tồn tại -> 404');
  check((await call('POST', `/api/admin/users/${a.id}/lock`, adm.token, {})).status === 400, 'khóa không có lý do -> 400');
  const lk = await call('POST', `/api/admin/users/${a.id}/lock`, adm.token, { reason: 'Spam chat' });
  check(lk.status === 200 && lk.body.data.status === 'LOCKED', 'khóa thành công');
  await sleep(400);
  check(!a.socket!.connected && !!lastOf(a, 'disconnect'), 'socket đang mở của người bị khóa bị ngắt');
  const over = lastOf(b, 'game:over')?.data;
  check(over?.reason === 'abandoned' && over?.winner === 'black' && over?.gameId === gid, 'đối thủ nhận game:over abandoned và thắng', JSON.stringify(over)?.slice(0, 120));
  const g1 = await prisma.games.findUniqueOrThrow({ where: { id: gid } });
  check(g1.status === 'FINISHED' && g1.result === 'BLACK_WIN' && g1.end_reason === 'abandoned', 'ván lưu: BLACK_WIN / abandoned');
  const [eA, eB] = [await eloOf(a.id), await eloOf(b.id)];
  check(eA < eloA && eB > eloB, 'ván có tính Elo: người bị khóa thua bình thường', `${eloA}->${eA}, ${eloB}->${eB}`);
  const lg = await call('POST', '/api/auth/login', undefined, { email: `${a.name}@chess.local`, password: PASSWORD });
  check(lg.status === 403 && lg.body.error.code === 'ACCOUNT_LOCKED', 'đăng nhập bị từ chối ACCOUNT_LOCKED');
  const old = await call('GET', '/api/users/me/stats', a.token);
  check(old.status === 403 && old.body.error.code === 'ACCOUNT_LOCKED', 'token cũ bị từ chối ACCOUNT_LOCKED (requireAuth)');
  const hs = await new Promise<string>((resolve) => {
    const s = io(API, { auth: { token: a.token }, reconnection: false, transports: ['websocket'] });
    sockets.push(s);
    s.once('connect', () => resolve('connected'));
    s.once('connect_error', (e) => resolve(e.message));
  });
  check(hs === 'ACCOUNT_LOCKED', 'socket handshake bị từ chối ACCOUNT_LOCKED', hs);
  check((await call('POST', `/api/admin/users/${a.id}/lock`, adm.token, { reason: 'lại' })).status === 409, 'khóa lần hai -> 409');

  console.log('\n--- Khóa khi đang ở phòng chờ / ván không tính Elo');
  await connect(c);
  const room = await emit(c, 'room:create', { timeControl: '3+2', color: 'white', rated: false });
  check((await call('POST', `/api/admin/users/${c.id}/lock`, adm.token, { reason: 'Gian lận' })).status === 200, 'khóa chủ phòng đang chờ');
  await sleep(300);
  const rw = await prisma.games.findUniqueOrThrow({ where: { id: room.data.gameId } });
  check(rw.status === 'ABORTED', 'phòng chờ bị hủy', rw.status);
  check(!c.socket!.connected, 'socket chủ phòng bị ngắt');
  await connect(b);
  const joinDead = await emit(b, 'room:join', { code: room.data.code });
  check(!joinDead.ok, 'không vào được phòng đã bị hủy', joinDead.error?.code);

  console.log('\n--- Mở khóa');
  const ul2 = await call('POST', `/api/admin/users/${a.id}/unlock`, adm.token, {});
  check(ul2.status === 200 && ul2.body.data.status === 'ACTIVE', 'mở khóa thành công');
  const lg2 = await call('POST', '/api/auth/login', undefined, { email: `${a.name}@chess.local`, password: PASSWORD });
  check(lg2.status === 200, 'đăng nhập lại được');
  check((await call('POST', `/api/admin/users/${a.id}/unlock`, adm.token, {})).status === 409, 'mở khóa người không bị khóa -> 409');
  const locked = await call('GET', `/api/admin/users?status=LOCKED&q=_${stamp}`, adm.token);
  check(locked.body.data.total === 1 && locked.body.data.items[0].id === c.id, 'lọc status=LOCKED');

  console.log('\n--- Reset mật khẩu');
  const rp = await call('POST', `/api/admin/users/${d.id}/reset-password`, adm.token);
  const temp: string = rp.body.data?.tempPassword;
  check(rp.status === 200 && typeof temp === 'string' && temp.length === 12, 'trả về mật khẩu tạm 12 ký tự');
  check(/[a-z]/.test(temp) && /[A-Z]/.test(temp) && /\d/.test(temp) && /[^A-Za-z0-9]/.test(temp), 'mật khẩu tạm có đủ chữ thường, hoa, số, ký hiệu');
  check((await call('POST', '/api/auth/login', undefined, { email: `${d.name}@chess.local`, password: temp })).status === 200, 'đăng nhập được bằng mật khẩu tạm');
  check((await call('POST', '/api/auth/login', undefined, { email: `${d.name}@chess.local`, password: PASSWORD })).status === 401, 'mật khẩu cũ không còn dùng được');
  const dbU = await prisma.users.findUniqueOrThrow({ where: { id: d.id } });
  check(!dbU.password_hash.includes(temp), 'CSDL chỉ lưu bản băm');

  console.log('\n--- Hủy ván');
  const e = await newUser('e');
  const f = await newUser('f');
  await connect(e);
  await connect(f);
  const gid2 = await newGame(e, f, true);
  await emit(e, 'game:move', { gameId: gid2, from: 'e2', to: 'e4' });
  const [eE, eF] = [await eloOf(e.id), await eloOf(f.id)];
  const gl = await call('GET', `/api/admin/games?status=ACTIVE&q=adm_e_${stamp}`, adm.token);
  const gi = gl.body.data.items[0];
  check(gl.body.data.total === 1 && gi.id === gid2 && gi.white.username === e.name && gi.black.username === f.name && gi.mode === 'PVP' && gi.timeControl === '3+2' && gi.status === 'ACTIVE', 'danh sách ván: người chơi/trạng thái/thời gian/chế độ');
  check((await call('POST', `/api/admin/games/${gid2}/cancel`, adm.token, {})).status === 400, 'hủy không có lý do -> 400');
  check((await call('POST', '/api/admin/games/99999999/cancel', adm.token, { reason: 'x' })).status === 404, 'ván không tồn tại -> 404');
  const cn = await call('POST', `/api/admin/games/${gid2}/cancel`, adm.token, { reason: 'Ván treo' });
  check(cn.status === 200, 'hủy ván treo');
  await sleep(300);
  for (const p of [e, f]) {
    const o = lastOf(p, 'game:over')?.data;
    check(o?.reason === 'cancelled' && o?.gameId === gid2 && o?.winner === null && o?.result === null && o?.elo === null, `${p.name === e.name ? 'bên trắng' : 'bên đen'} nhận game:over cancelled`);
  }
  check((await eloOf(e.id)) === eE && (await eloOf(f.id)) === eF, 'Elo không đổi');
  const g2 = await prisma.games.findUniqueOrThrow({ where: { id: gid2 } });
  check(g2.status === 'ABORTED' && !!g2.ended_at && g2.result === null, 'CSDL: ABORTED, có ended_at, không kết quả');
  const mv = await emit(f, 'game:move', { gameId: gid2, from: 'e7', to: 'e5' });
  check(!mv.ok, 'nước đi sau khi hủy bị từ chối', mv.error?.code);
  check((await call('POST', `/api/admin/games/${gid2}/cancel`, adm.token, { reason: 'lại' })).status === 409, 'hủy ván đã hủy -> 409');
  check((await emit(e, 'room:create', { timeControl: '3+2', color: 'white', rated: false })).ok, 'sau khi hủy, người chơi tạo được phòng mới');
  check((await call('POST', `/api/admin/games/${gid}/cancel`, adm.token, { reason: 'x' })).status === 409, 'hủy ván đã kết thúc -> 409');
  // Phòng chờ
  const waitRoom = await emit(f, 'room:create', { timeControl: '3+2', color: 'white', rated: false });
  check(waitRoom.ok && (await call('POST', `/api/admin/games/${waitRoom.data.gameId}/cancel`, adm.token, { reason: 'Dọn phòng' })).status === 200, 'hủy được phòng WAITING');
  const afterAll = await call('GET', `/api/admin/games?status=ABORTED&q=adm_f_${stamp}`, adm.token);
  check(afterAll.body.data.total >= 2, 'lọc status=ABORTED', String(afterAll.body.data.total));

  console.log('\n--- Audit log');
  const al = await call('GET', '/api/admin/audit-logs?limit=100', adm.token);
  const mine = (al.body.data.items as any[]).filter((x) => x.admin?.id === adm.id);
  const count = (act: string) => mine.filter((x) => x.action === act).length;
  check(mine.length === auditBefore + 6, 'đủ 6 bản ghi cho các thao tác thành công', String(mine.length));
  check(count('user.lock') === 2 && count('user.unlock') === 1 && count('user.reset_password') === 1 && count('game.cancel') === 2, 'số bản ghi theo từng action');
  const lockLog = mine.find((x) => x.action === 'user.lock' && x.targetId === a.id);
  check(lockLog?.reason === 'Spam chat' && lockLog.targetType === 'user' && lockLog.targetName === a.name && !!lockLog.createdAt && !!lockLog.ip, 'bản ghi khóa: admin, đối tượng, lý do, giờ, ip', JSON.stringify(lockLog));
  check(!JSON.stringify(al.body).includes(temp), 'audit log không chứa mật khẩu tạm');
  const times = (al.body.data.items as any[]).map((x) => +new Date(x.createdAt));
  check(times.every((t, i) => i === 0 || times[i - 1] >= t), 'mới nhất lên đầu');
  const onlyCancel = await call('GET', '/api/admin/audit-logs?action=game.cancel&limit=100', adm.token);
  check(onlyCancel.body.data.items.every((x: any) => x.action === 'game.cancel') && onlyCancel.body.data.items.length >= 2, 'lọc theo action');
  check((await call('GET', '/api/admin/audit-logs?action=abc', adm.token)).status === 400, 'action sai -> 400');
  const p1 = await call('GET', '/api/admin/audit-logs?limit=3&page=1', adm.token);
  check(p1.body.data.items.length === 3 && p1.body.data.totalPages === Math.ceil(p1.body.data.total / 3), 'phân trang audit log');

  console.log('\n--- Thống kê');
  const st = (await call('GET', '/api/admin/stats', adm.token)).body.data;
  const [tu, tg, ag, lu] = await Promise.all([prisma.users.count(), prisma.games.count(), prisma.games.count({ where: { status: 'ACTIVE' } }), prisma.users.count({ where: { status: 'LOCKED' } })]);
  check(st.totalUsers === tu && st.totalGames === tg && st.activeGames === ag && st.lockedUsers === lu, 'tổng người dùng/ván/ván đang chơi/tài khoản khóa khớp CSDL', JSON.stringify(st).slice(0, 140));
  const live = [adm, a, b, c, d, e, f].filter((p) => p.socket?.connected);
  const liveIds = new Set(live.map((p) => p.id));
  check(st.onlineUsers >= liveIds.size, `online >= số người đang có socket (${liveIds.size})`, String(st.onlineUsers));
  check(st.newUsersByDay.length === 14 && st.gamesByDay.length === 14, 'chuỗi 14 ngày');
  const sum = (arr: { count: number }[]) => arr.reduce((s, x) => s + x.count, 0);
  const since = new Date(Date.now() - 15 * 86400_000);
  check(sum(st.newUsersByDay) <= (await prisma.users.count({ where: { created_at: { gte: since } } })) && sum(st.newUsersByDay) >= 6, 'đăng ký mới theo ngày', String(sum(st.newUsersByDay)));
  check(st.gamesToday === st.gamesByDay[13].count && st.gamesToday >= 3, 'ván hôm nay = ngày cuối của chuỗi', String(st.gamesToday));
  check(/^\d{4}-\d{2}-\d{2}$/.test(st.gamesByDay[0].day) && st.gamesByDay.every((x: any, i: number, arr: any[]) => i === 0 || x.day > arr[i - 1].day), 'ngày dạng YYYY-MM-DD, tăng dần');
}

main()
  .catch((err) => {
    failed++;
    console.error('LỖI:', err);
  })
  .finally(async () => {
    sockets.forEach((s) => s.close());
    try {
      if (created.length) {
        const games = (await prisma.games.findMany({ where: { OR: [{ white_id: { in: created } }, { black_id: { in: created } }] }, select: { id: true } })).map((g) => g.id);
        await prisma.audit_logs.deleteMany({ where: { user_id: { in: created } } });
        await prisma.rating_history.deleteMany({ where: { user_id: { in: created } } });
        await prisma.chat_messages.deleteMany({ where: { game_id: { in: games } } });
        await prisma.moves.deleteMany({ where: { game_id: { in: games } } });
        await prisma.rating_history.deleteMany({ where: { game_id: { in: games } } });
        await prisma.games.deleteMany({ where: { id: { in: games } } });
        await prisma.users.deleteMany({ where: { id: { in: created } } });
      }
    } catch (err) {
      console.error('Dọn dữ liệu thử thất bại:', err);
    }
    console.log(`\n${failed === 0 ? 'TẤT CẢ ĐỀU ĐẠT' : `CÓ ${failed} LỖI`} (${total} kiểm tra)`);
    await prisma.$disconnect();
    process.exit(failed === 0 ? 0 : 1);
  });
