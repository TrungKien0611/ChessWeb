// Kiểm thử REST lịch sử ván: GET /api/games, GET /api/games/:id, GET /api/users/me/stats.
// Cần server đang chạy và đã chạy seed.sql (player1..player3). Ván thử được tạo bằng socket (thắng, thua, hòa).
// Chạy: npm run test:history   (khoảng 10 giây)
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
type Client = { socket: Socket; name: string; token: string };
type Res = { status: number; body: any };

async function post(path: string, body: unknown): Promise<Res> {
  const res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
async function get(path: string, token?: string): Promise<Res> {
  const res = await fetch(`${API}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: await res.json() };
}
const login = async (email: string) => {
  const r = await post('/api/auth/login', { email, password: PASSWORD });
  if (r.status !== 200) throw new Error(`Đăng nhập ${email} thất bại (${r.status}). Đã chạy seed.sql chưa?`);
  return r.body.data.token as string;
};
async function connect(name: string, token: string): Promise<Client> {
  const socket = io(API, { auth: { token }, reconnection: false, transports: ['websocket'] });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (e) => reject(new Error(`${name}: ${e.message}`)));
  });
  return { socket, name, token };
}
const emit = (c: Client, event: string, payload?: unknown): Promise<Ack> =>
  new Promise((resolve) => c.socket.timeout(3000).emit(event, payload, (err: Error | null, ack: Ack) => resolve(err ? { ok: false, error: { code: 'TIMEOUT', message: 'không có ack' } } : ack)));

/** `white` tạo phòng chọn Trắng, `black` vào; trả về gameId. */
async function newGame(white: Client, black: Client): Promise<number> {
  const created = await emit(white, 'room:create', { timeControl: '3+2', color: 'white' });
  const joined = await emit(black, 'room:join', { code: created.data?.code });
  if (!created.ok || !joined.ok) throw new Error(`Không tạo được ván: ${JSON.stringify([created, joined])}`);
  return created.data.gameId;
}
async function play(gid: number, white: Client, black: Client, moves: [string, string][]) {
  for (let i = 0; i < moves.length; i++) {
    const r = await emit(i % 2 === 0 ? white : black, 'game:move', { gameId: gid, from: moves[i][0], to: moves[i][1] });
    if (!r.ok) throw new Error(`Nước ${i + 1} (${moves[i].join('')}) bị từ chối: ${r.error?.code}`);
  }
}

const ids = (r: Res) => (r.body.data?.items ?? []).map((i: any) => i.id);

async function main() {
  console.log(`Server: ${API}\n`);
  const [t1, t2, t3] = await Promise.all([login('player1@chess.local'), login('player2@chess.local'), login('player3@chess.local')]);
  const [P1, P2, P3] = await Promise.all([connect('player1', t1), connect('player2', t2), connect('player3', t3)]);

  // Mốc trước khi tạo ván (CSDL có thể còn ván của các lần test trước)
  const base = {
    p1: (await get('/api/users/me/stats', t1)).body.data,
    p2: (await get('/api/users/me/stats', t2)).body.data,
    p3: (await get('/api/users/me/stats', t3)).body.data,
  };
  const baseFilter = async (f: string) => (await get(`/api/games?result=${f}&limit=1`, t1)).body.data.total as number;
  const b = { all: await baseFilter('all'), win: await baseFilter('win'), loss: await baseFilter('loss'), draw: await baseFilter('draw') };

  console.log('--- Tạo ván thử bằng socket');
  // G1: player1 (Trắng) chiếu hết player2 bằng nước mate "mồ côi" -> player1 thắng
  const g1 = await newGame(P1, P2);
  await play(g1, P1, P2, [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'], ['h5', 'f7']]);
  await sleep(150);
  // G2: player2 (Trắng) đấu player1 (Đen); player1 đầu hàng -> player1 thua
  const g2 = await newGame(P2, P1);
  await play(g2, P2, P1, [['e2', 'e4'], ['e7', 'e5']]);
  await emit(P1, 'game:resign', { gameId: g2 });
  await sleep(150);
  // G3: player1 (Trắng) hòa player3 do thỏa thuận
  const g3 = await newGame(P1, P3);
  await play(g3, P1, P3, [['e2', 'e4'], ['e7', 'e5']]);
  await emit(P1, 'game:offer_draw', { gameId: g3 });
  await emit(P3, 'game:accept_draw', { gameId: g3 });
  await sleep(150);
  // G4: player3 (Trắng) bị player1 (Đen) chiếu hết kiểu "mate hai nước" -> player1 thắng
  const g4 = await newGame(P3, P1);
  await play(g4, P3, P1, [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]);
  await sleep(150);
  // G5: player2 (Trắng) đang đấu player3, CHƯA kết thúc
  const g5 = await newGame(P2, P3);
  await play(g5, P2, P3, [['e2', 'e4']]);
  console.log(`   ván: G1=${g1} G2=${g2} G3=${g3} G4=${g4} (kết thúc), G5=${g5} (đang chơi)\n`);

  console.log('--- Xác thực');
  check((await get('/api/games')).status === 401, 'GET /api/games không có token -> 401');
  check((await get(`/api/games/${g1}`)).status === 401, 'GET /api/games/:id không có token -> 401');
  check((await get('/api/users/me/stats')).status === 401, 'GET /api/users/me/stats không có token -> 401');
  const bad = await get('/api/games', 'khong.phai.token');
  check(bad.status === 401 && bad.body.error?.code === 'INVALID_TOKEN', 'token sai -> 401 INVALID_TOKEN', JSON.stringify(bad.body));

  console.log('\n--- Danh sách lịch sử');
  const l1 = await get('/api/games?limit=50', t1);
  const d1 = l1.body.data;
  check(l1.status === 200 && d1.total === b.all + 4, 'player1: thêm đúng 4 ván đã kết thúc (không tính ván đang chơi)', `${b.all} -> ${d1.total}`);
  check(JSON.stringify(ids(l1).slice(0, 4)) === JSON.stringify([g4, g3, g2, g1]), 'mới nhất trước: G4, G3, G2, G1', JSON.stringify(ids(l1).slice(0, 4)));
  const byId = (d: any, id: number) => d.items.find((i: any) => i.id === id);
  const i1 = byId(d1, g1), i2 = byId(d1, g2), i3 = byId(d1, g3), i4 = byId(d1, g4);
  check(i1.outcome === 'win' && i1.color === 'white' && i1.reason === 'checkmate' && i1.result === '1-0', 'G1 theo player1: thắng, Trắng, chiếu hết, 1-0');
  check(i2.outcome === 'loss' && i2.color === 'black' && i2.reason === 'resign' && i2.result === '1-0', 'G2 theo player1: thua, Đen, đầu hàng');
  check(i3.outcome === 'draw' && i3.color === 'white' && i3.reason === 'agreement' && i3.result === '1/2-1/2', 'G3 theo player1: hòa, thỏa thuận');
  check(i4.outcome === 'win' && i4.color === 'black' && i4.reason === 'checkmate' && i4.result === '0-1', 'G4 theo player1: thắng bằng quân Đen');
  check(i1.opponent.username === 'player2' && i3.opponent.username === 'player3' && i4.opponent.username === 'player3' && typeof i1.opponent.id === 'number', 'đối thủ đúng (id, username)');
  check(i1.movesCount === 7 && i2.movesCount === 2 && i4.movesCount === 4, 'số nước đúng', `${i1.movesCount}/${i2.movesCount}/${i4.movesCount}`);
  check(i1.timeControl === '3+2' && i1.rated === false && !Number.isNaN(Date.parse(i1.endedAt)), 'bộ thời gian, rated, ngày kết thúc hợp lệ');
  check(!ids(l1).includes(g5), 'ván đang chơi không có trong lịch sử');

  const l2 = (await get('/api/games?limit=50', t2)).body.data;
  check(byId(l2, g1)?.outcome === 'loss' && byId(l2, g2)?.outcome === 'win' && byId(l2, g1)?.color === 'black' && byId(l2, g2)?.color === 'white', 'player2: G1 thua (Đen), G2 thắng (Trắng): kết quả theo góc nhìn từng người');
  check(!byId(l2, g3) && !byId(l2, g4) && !byId(l2, g5), 'player2 không thấy ván của người khác (G3, G4) hay ván đang chơi (G5)');
  const l3 = (await get('/api/games?limit=50', t3)).body.data;
  check(byId(l3, g3)?.outcome === 'draw' && byId(l3, g4)?.outcome === 'loss' && byId(l3, g4)?.color === 'white' && !byId(l3, g1) && !byId(l3, g2), 'player3: G3 hòa, G4 thua (Trắng), không thấy G1/G2');

  console.log('\n--- Phân trang');
  const pa = (await get('/api/games?page=1&limit=2', t1)).body.data;
  const pb = (await get('/api/games?page=2&limit=2', t1)).body.data;
  check(JSON.stringify(pa.items.map((i: any) => i.id)) === JSON.stringify([g4, g3]) && JSON.stringify(pb.items.map((i: any) => i.id)) === JSON.stringify([g2, g1]), 'limit=2: trang 1 = G4,G3; trang 2 = G2,G1');
  check(pa.total === b.all + 4 && pa.totalPages === Math.ceil((b.all + 4) / 2) && pa.page === 1 && pa.limit === 2, 'total, totalPages, page, limit đúng', JSON.stringify({ t: pa.total, tp: pa.totalPages }));
  const far = (await get('/api/games?page=9999&limit=2', t1)).body.data;
  check(far.items.length === 0 && far.total === b.all + 4, 'trang vượt quá: items rỗng nhưng total vẫn đúng');
  const dflt = (await get('/api/games', t1)).body.data;
  check(dflt.page === 1 && dflt.limit === 10 && dflt.items.length <= 10, 'mặc định page=1, limit=10');

  console.log('\n--- Lọc kết quả');
  const fw = await get('/api/games?result=win&limit=50', t1), fl = await get('/api/games?result=loss&limit=50', t1), fd = await get('/api/games?result=draw&limit=50', t1);
  check(fw.body.data.total === b.win + 2 && JSON.stringify(ids(fw).slice(0, 2)) === JSON.stringify([g4, g1]) && fw.body.data.items.every((i: any) => i.outcome === 'win'), 'result=win: thêm G4, G1 và chỉ toàn ván thắng');
  check(fl.body.data.total === b.loss + 1 && ids(fl)[0] === g2 && fl.body.data.items.every((i: any) => i.outcome === 'loss'), 'result=loss: thêm G2 và chỉ toàn ván thua');
  check(fd.body.data.total === b.draw + 1 && ids(fd)[0] === g3 && fd.body.data.items.every((i: any) => i.outcome === 'draw'), 'result=draw: thêm G3 và chỉ toàn ván hòa');
  check((await get('/api/games?result=all&limit=1', t1)).body.data.total === b.all + 4, 'result=all giống không lọc');
  for (const q of ['result=abc', 'limit=0', 'limit=51', 'page=0', 'page=abc', 'limit=1.5']) {
    const r = await get(`/api/games?${q}`, t1);
    check(r.status === 400 && r.body.error?.code === 'VALIDATION_ERROR' && !r.body.data, `?${q} -> 400 VALIDATION_ERROR`);
  }

  console.log('\n--- Chi tiết ván');
  const dt = await get(`/api/games/${g1}`, t1);
  const g = dt.body.data;
  check(dt.status === 200 && g.id === g1 && g.myColor === 'white' && g.outcome === 'win' && g.result === '1-0' && g.reason === 'checkmate', 'player1 xem G1: thông tin, kết quả, lý do');
  check(g.white.username === 'player1' && g.black.username === 'player2' && g.timeControl === '3+2' && g.mode === 'PVP' && g.rated === false, 'thông tin hai bên, bộ thời gian');
  check(g.moves.length === 7 && g.moves.every((m: any, i: number) => m.ply === i + 1) && g.moves[6].san === 'Qxf7#' && g.moves[0].san === 'e4' && g.moves[0].uci === 'e2e4', 'đủ 7 nước theo thứ tự (ply 1..7), SAN/UCI đúng');
  check(g.moves.every((m: any) => typeof m.fen === 'string' && m.fen.split(' ').length === 6 && typeof m.timeSpentMs === 'number' && typeof m.clockAfterMs === 'number') && g.moves[0].fen.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b '), 'mỗi nước có fen sau nước đi, thời gian đã dùng và đồng hồ còn lại');
  check(typeof g.pgn === 'string' && g.pgn.includes('1. e4 e5') && g.pgn.includes('Qxf7#') && g.pgn.includes('[White "player1"]'), 'PGN đầy đủ');
  check((await get(`/api/games/${g1}`, t2)).body.data?.myColor === 'black' && (await get(`/api/games/${g1}`, t2)).body.data?.outcome === 'loss', 'player2 xem G1: myColor Đen, kết quả thua (theo góc nhìn của họ)');
  const out = await get(`/api/games/${g1}`, t3);
  check(out.status === 403 && out.body.error?.code === 'FORBIDDEN', 'người ngoài (player3) xem G1 -> 403 FORBIDDEN', JSON.stringify(out.body));
  const active = await get(`/api/games/${g5}`, t2);
  check(active.status === 409 && active.body.error?.code === 'GAME_NOT_FINISHED', 'ván chưa kết thúc (người chơi xem) -> 409 GAME_NOT_FINISHED', JSON.stringify(active.body));
  check((await get(`/api/games/${g5}`, t1)).status === 403, 'ván chưa kết thúc mà người ngoài xem -> 403 (không lộ trạng thái)');
  const nf = await get('/api/games/99999999', t1);
  check(nf.status === 404 && nf.body.error?.code === 'NOT_FOUND', 'ván không tồn tại -> 404 NOT_FOUND');
  for (const id of ['abc', '0', '-5']) check((await get(`/api/games/${id}`, t1)).status === 400, `/api/games/${id} -> 400`);

  // ADMIN xem được ván của người khác
  const uname = `hist_admin_${Date.now() % 1_000_000}`;
  const reg = await post('/api/auth/register', { username: uname, email: `${uname}@chess.local`, password: PASSWORD });
  await prisma.users.update({ where: { id: reg.body.data.user.id }, data: { role: 'ADMIN' } });
  const adm = await get(`/api/games/${g1}`, reg.body.data.token);
  check(adm.status === 200 && adm.body.data.myColor === null && adm.body.data.outcome === null && adm.body.data.moves.length === 7, 'ADMIN xem được ván của người khác (myColor/outcome = null)');
  const newbie = await get('/api/users/me/stats', reg.body.data.token);
  check(newbie.body.data.games === 0 && newbie.body.data.winRate === 0 && newbie.body.data.recent.length === 0 && newbie.body.data.elo === 1200, 'người chưa có ván: stats toàn 0, winRate 0, recent rỗng');
  check((await get('/api/games', reg.body.data.token)).body.data.total === 0, 'người chưa có ván: lịch sử rỗng (admin không thấy ván người khác trong danh sách)');
  await prisma.users.delete({ where: { id: reg.body.data.user.id } });

  console.log('\n--- Thống kê /api/users/me/stats');
  const s1 = (await get('/api/users/me/stats', t1)).body.data;
  const s2 = (await get('/api/users/me/stats', t2)).body.data;
  const s3 = (await get('/api/users/me/stats', t3)).body.data;
  check(s1.games === base.p1.games + 4 && s1.wins === base.p1.wins + 2 && s1.draws === base.p1.draws + 1 && s1.losses === base.p1.losses + 1, 'player1: +4 ván (2 thắng, 1 hòa, 1 thua)', JSON.stringify({ g: s1.games, w: s1.wins, d: s1.draws, l: s1.losses }));
  check(s2.games === base.p2.games + 2 && s2.wins === base.p2.wins + 1 && s2.losses === base.p2.losses + 1 && s2.draws === base.p2.draws, 'player2: +2 ván (1 thắng, 1 thua), ván đang chơi không tính');
  check(s3.games === base.p3.games + 2 && s3.draws === base.p3.draws + 1 && s3.losses === base.p3.losses + 1, 'player3: +2 ván (1 hòa, 1 thua)');
  check(s1.wins + s1.draws + s1.losses === s1.games && s1.winRate === Math.round((s1.wins / s1.games) * 1000) / 10, 'winRate = thắng / tổng (phần trăm, 1 chữ số thập phân)', String(s1.winRate));
  check(typeof s1.elo === 'number' && s1.recent.length === 5 && JSON.stringify(s1.recent.slice(0, 4).map((i: any) => i.id)) === JSON.stringify([g4, g3, g2, g1]), 'elo hiện tại và 5 ván gần nhất (mới nhất trước)');

  await emit(P2, 'game:resign', { gameId: g5 }); // dọn ván đang chơi để lần chạy sau không bị ALREADY_IN_GAME
  for (const c of [P1, P2, P3]) c.socket.close();
  console.log(`\n${total - failed}/${total} đạt${failed ? `, ${failed} LỖI` : ''}`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Script lỗi:', err);
  await prisma.$disconnect();
  process.exit(1);
});
