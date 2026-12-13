// Kiểm thử Elo, bảng xếp hạng, hồ sơ: game:over.elo, users.elo/wins/draws/losses, rating_history,
// GET /api/leaderboard, GET /api/users/:id/profile, GET /api/users/:id/rating-history, GET /api/users/me/stats (rank).
// Cần server đang chạy. Script tự tạo người dùng tạm (elo_test_*) và xóa hết dữ liệu của họ khi xong.
// Chạy: npm run test:elo
import '../src/config/env';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { computeElo } from '../src/game/elo';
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
type Client = { socket: Socket; name: string; token: string; id: number; overs: any[] };
type Res = { status: number; body: any };
type Move = [string, string];

async function post(path: string, body: unknown): Promise<Res> {
  const res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
async function get(path: string, token?: string): Promise<Res> {
  const res = await fetch(`${API}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: await res.json() };
}
const emit = (c: Client, event: string, payload?: unknown): Promise<Ack> =>
  new Promise((resolve) => c.socket.timeout(3000).emit(event, payload, (err: Error | null, ack: Ack) => resolve(err ? { ok: false, error: { code: 'TIMEOUT', message: 'không có ack' } } : ack)));

const stamp = Date.now() % 1_000_000;
const created: { id: number; token: string; name: string }[] = [];
async function newUser(tag: string) {
  const name = `elo_test_${tag}_${stamp}`;
  const r = await post('/api/auth/register', { username: name, email: `${name}@chess.local`, password: PASSWORD });
  if (r.status !== 201 && r.status !== 200) throw new Error(`Không tạo được ${name}: ${JSON.stringify(r.body)}`);
  const u = { id: r.body.data.user.id as number, token: r.body.data.token as string, name };
  created.push(u);
  return u;
}
async function connect(u: { id: number; token: string; name: string }): Promise<Client> {
  const socket = io(API, { auth: { token: u.token }, reconnection: false, transports: ['websocket'] });
  const c: Client = { socket, name: u.name, token: u.token, id: u.id, overs: [] };
  socket.on('game:over', (p) => c.overs.push(p));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (e) => reject(new Error(`${u.name}: ${e.message}`)));
  });
  return c;
}
const setUser = (id: number, data: Record<string, unknown>) => prisma.users.update({ where: { id }, data });
const userRow = (id: number) => prisma.users.findUniqueOrThrow({ where: { id } });

async function newGame(white: Client, black: Client, rated: boolean): Promise<{ gid: number; joined: Ack }> {
  const created = await emit(white, 'room:create', { timeControl: '3+2', color: 'white', rated });
  const joined = await emit(black, 'room:join', { code: created.data?.code });
  if (!created.ok || !joined.ok) throw new Error(`Không tạo được ván: ${JSON.stringify([created, joined])}`);
  return { gid: created.data.gameId, joined };
}
async function play(gid: number, white: Client, black: Client, moves: Move[]) {
  for (let i = 0; i < moves.length; i++) {
    const r = await emit(i % 2 === 0 ? white : black, 'game:move', { gameId: gid, from: moves[i][0], to: moves[i][1] });
    if (!r.ok) throw new Error(`Nước ${i + 1} bị từ chối: ${r.error?.code}`);
  }
}
const MATE: Move[] = [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'], ['h5', 'f7']]; // Trắng chiếu hết
const history = (gid: number) => prisma.rating_history.findMany({ where: { game_id: gid }, orderBy: { user_id: 'asc' } });
const lastOver = (c: Client, gid: number) => c.overs.find((o) => o.gameId === gid);

async function main() {
  console.log(`Server: ${API}\n`);

  console.log('--- Công thức computeElo (hàm thuần)');
  const eq = computeElo(1200, 1200, 1);
  check(eq.white.after === 1216 && eq.black.after === 1184, '1200 vs 1200, Trắng thắng -> 1216 / 1184');
  const dr = computeElo(1200, 1200, 0.5);
  check(dr.white.delta === 0 && dr.black.delta === 0, '1200 vs 1200, hòa -> không đổi');
  check(computeElo(1400, 1000, 1).white.delta === 3, '1400 thắng 1000 -> +3');
  check(computeElo(1000, 1400, 1).white.delta === 29 && computeElo(1000, 1400, 1).black.delta === -29, '1000 thắng 1400 -> +29 / -29');
  check(computeElo(105, 105, 0).white.after === 100 && computeElo(105, 105, 0).white.delta === -5, 'Elo tối thiểu 100 (105 thua -> 100, delta -5)');

  const [ua, ub, uc, ud, ue, uf] = await Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map(newUser));
  const A = await connect(ua);
  const B = await connect(ub);

  console.log('\n--- Ván xếp hạng 1200 vs 1200, A (Trắng) chiếu hết B');
  const g1 = await newGame(A, B, true);
  await play(g1.gid, A, B, MATE);
  await sleep(300);
  const o1 = lastOver(A, g1.gid);
  check(o1?.elo?.white?.before === 1200 && o1.elo.white.after === 1216 && o1.elo.white.delta === 16 && o1.elo.black.after === 1184 && o1.elo.black.delta === -16, 'game:over.elo: Trắng 1200->1216 (+16), Đen 1200->1184 (-16)', JSON.stringify(o1?.elo));
  check(JSON.stringify(lastOver(B, g1.gid)?.elo) === JSON.stringify(o1?.elo), 'cả hai người nhận cùng một eloChange');
  const a1 = await userRow(ua.id);
  const b1 = await userRow(ub.id);
  check(a1.elo === 1216 && b1.elo === 1184, 'users.elo trong CSDL: 1216 / 1184');
  check(a1.wins === 1 && a1.losses === 0 && b1.losses === 1 && b1.wins === 0 && a1.draws + b1.draws === 0, 'wins/losses của hai bên cập nhật');
  const h1 = await history(g1.gid);
  const hA = h1.find((r) => r.user_id === ua.id);
  const hB = h1.find((r) => r.user_id === ub.id);
  check(h1.length === 2 && hA?.elo_before === 1200 && hA.elo_after === 1216 && hB?.elo_before === 1200 && hB.elo_after === 1184, 'rating_history có đúng 2 dòng (trước/sau của từng người)');
  check(h1.reduce((s, r) => s + (r.elo_after - r.elo_before), 0) === 0, 'tổng thay đổi Elo của hai bên bằng 0');

  const re = new Promise<any>((resolve) => A.socket.once('game:state', resolve));
  const rj = await emit(A, 'game:rejoin', { gameId: g1.gid });
  const st = await Promise.race([re, sleep(1500).then(() => null)]);
  check(rj.ok && st?.status === 'FINISHED' && st.elo?.white?.after === 1216 && st.elo?.black?.after === 1184, 'game:state của ván đã kết thúc có elo', JSON.stringify(st?.elo));

  console.log('\n--- Kết thúc hai lần không cộng Elo hai lần');
  const again = await emit(A, 'game:resign', { gameId: g1.gid });
  check(!again.ok && again.error?.code === 'GAME_NOT_ACTIVE', 'đầu hàng sau khi ván đã xong -> GAME_NOT_ACTIVE');
  check((await userRow(ua.id)).elo === 1216 && (await history(g1.gid)).length === 2, 'Elo và rating_history không đổi');
  await setUser(ua.id, { elo: 1200, wins: 0, losses: 0, draws: 0 });
  await setUser(ub.id, { elo: 1200, wins: 0, losses: 0, draws: 0 });
  const g2 = await newGame(A, B, true);
  await play(g2.gid, A, B, [['e2', 'e4'], ['e7', 'e5']]);
  await Promise.all([emit(A, 'game:resign', { gameId: g2.gid }), emit(B, 'game:resign', { gameId: g2.gid })]); // hai sự kiện kết thúc gần như cùng lúc
  await sleep(300);
  const a2 = await userRow(ua.id);
  const b2 = await userRow(ub.id);
  const h2 = await history(g2.gid);
  check(h2.length === 2 && a2.wins + a2.losses + b2.wins + b2.losses === 2 && a2.elo + b2.elo === 2400 && Math.abs(a2.elo - 1200) === 16, 'hai người cùng đầu hàng: chỉ một kết quả, Elo cộng đúng một lần', JSON.stringify({ a: a2.elo, b: b2.elo, rows: h2.length }));

  console.log('\n--- Hòa 1200 vs 1200');
  await setUser(ua.id, { elo: 1200, wins: 0, losses: 0, draws: 0 });
  await setUser(ub.id, { elo: 1200, wins: 0, losses: 0, draws: 0 });
  const g3 = await newGame(A, B, true);
  await play(g3.gid, A, B, [['e2', 'e4'], ['e7', 'e5']]);
  await emit(A, 'game:offer_draw', { gameId: g3.gid });
  await emit(B, 'game:accept_draw', { gameId: g3.gid });
  await sleep(300);
  const o3 = lastOver(A, g3.gid);
  check(o3?.elo?.white.delta === 0 && o3.elo.black.delta === 0, 'game:over: delta 0 cho cả hai');
  const a3 = await userRow(ua.id);
  const b3 = await userRow(ub.id);
  check(a3.elo === 1200 && b3.elo === 1200 && a3.draws === 1 && b3.draws === 1, 'hòa: Elo giữ nguyên, draws +1 cho cả hai');
  check((await history(g3.gid)).length === 2, 'hòa vẫn ghi 2 dòng rating_history');

  console.log('\n--- Chênh lệch lớn');
  await setUser(ua.id, { elo: 1400 });
  await setUser(ub.id, { elo: 1000 });
  const g4 = await newGame(A, B, true);
  await play(g4.gid, A, B, [['e2', 'e4'], ['e7', 'e5']]);
  await emit(B, 'game:resign', { gameId: g4.gid }); // 1400 thắng 1000
  await sleep(300);
  const a4 = await userRow(ua.id);
  const b4 = await userRow(ub.id);
  check(a4.elo === 1403 && b4.elo === 997, '1400 thắng 1000: +3 / -3', `${a4.elo} / ${b4.elo}`);
  await setUser(ua.id, { elo: 1000 });
  await setUser(ub.id, { elo: 1400 });
  const g5 = await newGame(A, B, true);
  await play(g5.gid, A, B, [['e2', 'e4'], ['e7', 'e5']]);
  await emit(B, 'game:resign', { gameId: g5.gid }); // 1000 thắng 1400
  await sleep(300);
  const a5 = await userRow(ua.id);
  const b5 = await userRow(ub.id);
  check(a5.elo === 1029 && b5.elo === 1371, '1000 thắng 1400: +29 / -29', `${a5.elo} / ${b5.elo}`);

  console.log('\n--- Elo tối thiểu 100');
  await setUser(ua.id, { elo: 105 });
  await setUser(ub.id, { elo: 105 });
  const g6 = await newGame(A, B, true);
  await play(g6.gid, A, B, [['e2', 'e4'], ['e7', 'e5']]);
  await emit(A, 'game:resign', { gameId: g6.gid });
  await sleep(300);
  check((await userRow(ua.id)).elo === 100 && (await userRow(ub.id)).elo === 121, 'A (105) thua: về 100, không xuống dưới sàn', `${(await userRow(ua.id)).elo}`);

  console.log('\n--- Ván không xếp hạng');
  await setUser(ua.id, { elo: 1300, wins: 0, losses: 0, draws: 0 });
  await setUser(ub.id, { elo: 1100, wins: 0, losses: 0, draws: 0 });
  const g7 = await newGame(A, B, false);
  await play(g7.gid, A, B, MATE);
  await sleep(300);
  const o7 = lastOver(A, g7.gid);
  check(o7 && o7.elo === null && o7.result === '1-0', 'game:over.elo = null, vẫn có kết quả 1-0');
  const a7 = await userRow(ua.id);
  const b7 = await userRow(ub.id);
  check(a7.elo === 1300 && b7.elo === 1100 && a7.wins === 0 && b7.losses === 0, 'Elo và wins/losses không đổi');
  check((await history(g7.gid)).length === 0, 'không ghi rating_history');
  const gm = await prisma.games.findUniqueOrThrow({ where: { id: g7.gid } });
  check(gm.status === 'FINISHED' && gm.result === 'WHITE_WIN' && gm.end_reason === 'checkmate' && gm.is_rated === false, 'kết quả ván vẫn được lưu');

  console.log('\n--- Elo mới dùng cho ván kế tiếp (socket cập nhật)');
  await setUser(ua.id, { elo: 1200, wins: 0, losses: 0, draws: 0 });
  await setUser(ub.id, { elo: 1200, wins: 0, losses: 0, draws: 0 });
  const g8 = await newGame(A, B, true);
  await play(g8.gid, A, B, MATE);
  await sleep(300);
  const g9 = await newGame(A, B, false);
  const startState = await new Promise<any>((resolve) => {
    A.socket.emit('game:rejoin', { gameId: g9.gid });
    A.socket.once('game:state', resolve);
  });
  check(startState.players.white.elo === 1216 && startState.players.black.elo === 1184, 'ván sau hiển thị Elo mới của hai bên (1216 / 1184)', JSON.stringify([startState.players.white.elo, startState.players.black.elo]));
  await emit(A, 'game:resign', { gameId: g9.gid });
  await sleep(200);

  console.log('\n--- Bảng xếp hạng');
  // C: 9200, 1 ván; A: 9100, 5 ván; B: 9100, 7 ván (nhiều ván hơn đứng trước); D: 9300 nhưng bị khóa; E: 9999 nhưng chưa có ván xếp hạng; F: 9998 là ADMIN
  await setUser(uc.id, { elo: 9200, wins: 1 });
  await setUser(ua.id, { elo: 9100, wins: 3, losses: 2 });
  await setUser(ub.id, { elo: 9100, wins: 4, draws: 1, losses: 2 });
  await setUser(ud.id, { elo: 9300, wins: 3, status: 'LOCKED' });
  await setUser(ue.id, { elo: 9999 });
  await setUser(uf.id, { elo: 9998, wins: 3, role: 'ADMIN' });
  check((await get('/api/leaderboard')).status === 401, 'không có token -> 401');
  check((await get('/api/leaderboard?page=0', ua.token)).status === 400 && (await get('/api/leaderboard?limit=101', ua.token)).status === 400 && (await get('/api/leaderboard?limit=abc', ua.token)).status === 400, 'page/limit sai -> 400');
  const lb = await get('/api/leaderboard?limit=100', ua.token);
  const items: any[] = lb.body.data.items;
  const order = items.filter((i) => created.some((u) => u.id === i.id)).map((i) => i.id);
  check(JSON.stringify(order) === JSON.stringify([uc.id, ub.id, ua.id]), 'thứ tự C (9200) > B (9100, 7 ván) > A (9100, 5 ván); D khóa, E chưa có ván, F admin bị loại', JSON.stringify(order));
  const first = items.findIndex((i) => i.id === uc.id);
  check(items[first].rank === first + 1 && items[first + 1].rank === first + 2 && items.every((it, i) => it.rank === i + 1), 'hạng liên tục từ 1');
  const itemB = items.find((i) => i.id === ub.id);
  check(itemB.games === 7 && itemB.winRate === 57.1 && itemB.elo === 9100 && itemB.username === ub.name && !('email' in itemB), 'mục B: số ván 7, tỉ lệ thắng 57.1, không có email');
  check(lb.body.data.me.id === ua.id && lb.body.data.me.rank === items.find((i) => i.id === ua.id).rank, 'me.rank của A khớp vị trí trong bảng');
  const lbE = await get('/api/leaderboard', ue.token);
  check(lbE.body.data.me.rank === null && lbE.body.data.me.games === 0, 'người chưa có ván xếp hạng: me.rank = null');
  const lbF = await get('/api/leaderboard', uf.token);
  check(lbF.body.data.me.rank === null, 'admin: me.rank = null');
  const p1 = await get('/api/leaderboard?page=1&limit=2', ua.token);
  const p2 = await get('/api/leaderboard?page=2&limit=2', ua.token);
  check(p1.body.data.items.length === 2 && p2.body.data.items[0].rank === 3 && p1.body.data.total === lb.body.data.total && p1.body.data.totalPages === Math.ceil(lb.body.data.total / 2), 'phân trang: trang 2 bắt đầu ở hạng 3, total/totalPages đúng');
  check(p1.body.data.items[0].id === items[0].id && p2.body.data.items[0].id === items[2].id, 'trang 1/2 khớp với bảng đầy đủ');

  console.log('\n--- Hồ sơ');
  const prof = await get(`/api/users/${ub.id}/profile`, ua.token);
  const pd = prof.body.data;
  check(prof.status === 200 && pd.username === ub.name && pd.elo === 9100 && pd.rank === itemB.rank && typeof pd.joinedAt === 'string', 'xem hồ sơ người khác: tên, Elo, hạng, ngày tham gia');
  check(!JSON.stringify(prof.body).includes('@') && !('email' in pd) && !('password_hash' in pd) && !('role' in pd) && !('status' in pd), 'hồ sơ không lộ email hay thông tin nhạy cảm');
  check(pd.games === pd.wins + pd.draws + pd.losses && Array.isArray(pd.recent) && pd.recent.length <= 10 && pd.recent.length > 0, 'hồ sơ có thắng/hòa/thua và ván gần đây (≤ 10)');
  check(pd.recent[0].opponent?.username === ua.name && ['win', 'loss', 'draw'].includes(pd.recent[0].outcome), 'ván gần đây theo góc nhìn của chủ hồ sơ');
  const nf = await get('/api/users/99999999/profile', ua.token);
  check(nf.status === 404 && nf.body.error?.code === 'NOT_FOUND', 'hồ sơ không tồn tại -> 404 NOT_FOUND');
  check((await get(`/api/users/${uf.id}/profile`, ua.token)).status === 404, 'admin không có hồ sơ công khai -> 404');
  check((await get('/api/users/abc/profile', ua.token)).status === 400 && (await get('/api/users/0/profile', ua.token)).status === 400, 'id sai -> 400');
  check((await get(`/api/users/${ub.id}/profile`)).status === 401, 'hồ sơ không có token -> 401');

  console.log('\n--- Lịch sử Elo');
  const rh = await get(`/api/users/${ua.id}/rating-history?limit=50`, ub.token);
  const pts: any[] = rh.body.data.items;
  check(rh.status === 200 && pts.length >= 5, 'rating-history trả các điểm Elo', String(pts.length));
  check(pts.every((p, i) => i === 0 || Date.parse(p.at) >= Date.parse(pts[i - 1].at)) && pts.every((p) => p.delta === p.after - p.before), 'sắp theo thời gian tăng dần, delta = sau - trước');
  const last = pts[pts.length - 1];
  check(last.gameId === g8.gid && last.before === 1200 && last.after === 1216, 'điểm cuối là ván g8 (1200 -> 1216)');
  const rh2 = await get(`/api/users/${ua.id}/rating-history?limit=2`, ub.token);
  check(rh2.body.data.items.length === 2 && rh2.body.data.items[1].gameId === g8.gid, 'limit=2 lấy 2 điểm gần nhất');
  check((await get(`/api/users/${ua.id}/rating-history?limit=0`, ub.token)).status === 400 && (await get(`/api/users/${ua.id}/rating-history?limit=201`, ub.token)).status === 400, 'limit sai -> 400');
  check((await get('/api/users/99999999/rating-history', ub.token)).status === 404, 'người không tồn tại -> 404');
  check((await get(`/api/users/${ua.id}/rating-history`)).status === 401, 'không có token -> 401');

  console.log('\n--- /api/users/me/stats có hạng');
  const me = await get('/api/users/me/stats', ua.token);
  check(me.body.data.rank === lb.body.data.me.rank && me.body.data.elo === 9100, 'stats.rank khớp bảng xếp hạng');
  check((await get('/api/users/me/stats', ue.token)).body.data.rank === null, 'chưa có ván xếp hạng: stats.rank = null');

  for (const c of [A, B]) c.socket.close();
}

async function cleanup() {
  const ids = created.map((u) => u.id);
  if (ids.length === 0) return;
  try {
    const games = await prisma.games.findMany({ where: { OR: [{ white_id: { in: ids } }, { black_id: { in: ids } }] }, select: { id: true } });
    const gids = games.map((g) => g.id);
    await prisma.rating_history.deleteMany({ where: { OR: [{ user_id: { in: ids } }, { game_id: { in: gids } }] } });
    await prisma.chat_messages.deleteMany({ where: { game_id: { in: gids } } });
    await prisma.moves.deleteMany({ where: { game_id: { in: gids } } });
    await prisma.games.deleteMany({ where: { id: { in: gids } } });
    await prisma.users.deleteMany({ where: { id: { in: ids } } });
  } catch (err) {
    console.error('Không dọn hết được dữ liệu thử (người dùng elo_test_*):', err);
  }
}

main()
  .catch((err) => {
    console.error('Script lỗi:', err);
    failed++;
  })
  .finally(async () => {
    await sleep(200);
    await cleanup();
    console.log(`\n${total - failed}/${total} đạt${failed ? `, ${failed} LỖI` : ''}`);
    await prisma.$disconnect();
    process.exit(failed ? 1 : 0);
  });
