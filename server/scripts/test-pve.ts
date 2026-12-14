// Kiểm thử đấu máy (pve:start): cần server đang chạy VÀ STOCKFISH_PATH trong .env của server.
// Script tự tạo một người dùng tạm (pve_test_*) và xóa hết dữ liệu của họ khi xong.
// Chạy: npm run test:pve   (khoảng 40 giây)
import '../src/config/env';
import { Chess } from 'chess.js';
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
type Client = { socket: Socket; token: string; id: number; moves: any[]; overs: any[]; starts: any[]; draws: any[] };

async function post(path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
}
async function get(path: string, token: string) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, body: (await res.json()) as any };
}
async function connect(token: string, id: number): Promise<Client> {
  const socket = io(API, { auth: { token }, reconnection: false, transports: ['websocket'] });
  const c: Client = { socket, token, id, moves: [], overs: [], starts: [], draws: [] };
  socket.on('game:move_ok', (p) => c.moves.push(p));
  socket.on('game:over', (p) => c.overs.push(p));
  socket.on('game:start', (p) => c.starts.push(p));
  socket.on('game:draw_declined', (p) => c.draws.push(p));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (e) => reject(new Error(e.message)));
  });
  return c;
}
const emit = (c: Client, event: string, payload?: unknown): Promise<Ack> =>
  new Promise((resolve) => c.socket.timeout(5000).emit(event, payload, (err: Error | null, ack: Ack) => resolve(err ? { ok: false, error: { code: 'TIMEOUT', message: 'không có ack' } } : ack)));
/** Chờ tới khi `pred()` đúng; trả về thời gian đã chờ (ms) hoặc -1 nếu quá hạn. */
async function until(pred: () => boolean, ms: number): Promise<number> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred()) return Date.now() - t0;
    await sleep(50);
  }
  return pred() ? Date.now() - t0 : -1;
}
const reset = (c: Client) => {
  c.moves.length = c.overs.length = c.starts.length = c.draws.length = 0;
};

const stamp = Date.now() % 1_000_000;
let userId = 0;

async function main() {
  console.log(`Server: ${API}\n`);
  const name = `pve_test_${stamp}`;
  const reg = await post('/api/auth/register', { username: name, email: `${name}@chess.local`, password: PASSWORD });
  if (reg.status !== 201 && reg.status !== 200) throw new Error(`Không tạo được người dùng thử: ${JSON.stringify(reg.body)}`);
  userId = reg.body.data.user.id;
  const token: string = reg.body.data.token;
  const P = await connect(token, userId);
  const eloBefore = reg.body.data.user.elo;

  console.log('--- Validate');
  check((await emit(P, 'pve:start', { level: 'god', color: 'white', timeControl: '3+2' })).error?.code === 'VALIDATION_ERROR', 'mức độ sai -> VALIDATION_ERROR');
  check((await emit(P, 'pve:start', { level: 'easy', color: 'green', timeControl: '3+2' })).error?.code === 'VALIDATION_ERROR', 'màu sai -> VALIDATION_ERROR');
  check((await emit(P, 'pve:start', { level: 'easy', color: 'white', timeControl: '1+1' })).error?.code === 'VALIDATION_ERROR', 'bộ thời gian sai -> VALIDATION_ERROR');

  const gameIds: number[] = [];
  for (const [level, label] of [['easy', 'Dễ'], ['medium', 'Trung bình'], ['hard', 'Khó']] as const) {
    console.log(`\n--- Mức ${level}: người cầm Trắng đi e2e4`);
    reset(P);
    const r = await emit(P, 'pve:start', { level, color: 'white', timeControl: '3+2' });
    if (!r.ok && r.error?.code === 'ENGINE_UNAVAILABLE') {
      throw new Error('Không chạy được Stockfish. Kiểm tra STOCKFISH_PATH trong server/.env rồi chạy lại server.');
    }
    check(r.ok && typeof r.data?.gameId === 'number', `pve:start (${level}) thành công`, JSON.stringify(r));
    const gid = r.data.gameId as number;
    gameIds.push(gid);
    await until(() => P.starts.length > 0, 1500);
    const st = P.starts[0];
    check(st?.mode === 'PVE' && st.status === 'ACTIVE' && st.color === 'white' && st.rated === false, 'game:start: mode PVE, ACTIVE ngay, không xếp hạng');
    check(st?.engine?.level === level && st.engine.color === 'black' && st.engine.name === `Stockfish (${label})` && st.players.black === null && st.players.white?.id === userId, 'game:start: engine {level, color, name}, bên máy players = null');
    const sent = await emit(P, 'game:move', { gameId: gid, from: 'e2', to: 'e4' });
    check(sent.ok, 'người đi e2e4');
    const waited = await until(() => P.moves.some((m) => m.ply === 2), 8000);
    check(waited >= 0, `máy đáp lại trong thời gian hợp lý`, `${waited} ms`);
    const reply = P.moves.find((m) => m.ply === 2);
    let legal = false;
    if (reply) {
      const chess = new Chess();
      chess.move('e4');
      try {
        chess.move({ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), promotion: reply.uci[4] });
        legal = reply.fen === chess.fen();
      } catch {
        legal = false;
      }
    }
    check(legal, 'nước của máy hợp lệ và FEN khớp', reply?.uci);
    check(reply?.turn === 'w' && waited >= 280, 'đến lượt Trắng sau nước của máy; máy có độ trễ tự nhiên (≥ 300ms)', `${waited} ms`);
    await sleep(1500);
    check(P.moves.length === 2, 'máy không đi thêm khi chưa đến lượt', `${P.moves.length} nước`);
    if (level === 'easy') {
      const again = await emit(P, 'game:move', { gameId: gid, from: 'd2', to: 'd4' });
      const again2 = await emit(P, 'game:move', { gameId: gid, from: 'd4', to: 'd5' });
      check(again.ok && !again2.ok && again2.error?.code === 'NOT_YOUR_TURN', 'đi hai nước liên tiếp: nước thứ hai (khi máy đang nghĩ/đã đi) bị từ chối', JSON.stringify(again2.error));
      await until(() => P.moves.length >= 4, 8000);

      console.log('\n--- Xin hòa, chat, ván khác');
      reset(P);
      await emit(P, 'game:offer_draw', { gameId: gid });
      await until(() => P.draws.length > 0, 2000);
      check(P.draws[0]?.by === 'black' && P.overs.length === 0, 'máy từ chối hòa: game:draw_declined {by: màu máy}, ván tiếp tục', JSON.stringify(P.draws[0]));
      check((await emit(P, 'chat:send', { gameId: gid, text: 'xin chào' })).error?.code === 'CHAT_DISABLED', 'chat trong ván máy bị khóa (CHAT_DISABLED)');
      const dup = await emit(P, 'pve:start', { level: 'easy', color: 'white', timeControl: '3+2' });
      check(!dup.ok && dup.error?.code === 'ALREADY_IN_GAME', 'đang có ván khác: pve:start -> ALREADY_IN_GAME', JSON.stringify(dup.error));
      const room = await emit(P, 'room:create', { timeControl: '3+2', color: 'white', rated: false });
      check(!room.ok && room.error?.code === 'ALREADY_IN_GAME', 'đang đấu máy: room:create -> ALREADY_IN_GAME');
      const q = await emit(P, 'queue:join', { timeControl: '3+2' });
      check(!q.ok && q.error?.code === 'ALREADY_IN_GAME', 'đang đấu máy: queue:join -> ALREADY_IN_GAME');
    }
    reset(P);
    await emit(P, 'game:resign', { gameId: gid });
    await until(() => P.overs.length > 0, 2000);
    const over = P.overs[0];
    check(over?.reason === 'resign' && over.winner === 'black' && over.elo === null, 'đầu hàng: máy thắng, game:over.elo = null', JSON.stringify(over));
  }

  console.log('\n--- Người cầm Đen: máy đi trước');
  reset(P);
  const b = await emit(P, 'pve:start', { level: 'medium', color: 'black', timeControl: '3+2' });
  check(b.ok, 'pve:start màu Đen');
  const bid = b.data?.gameId as number;
  gameIds.push(bid);
  const w1 = await until(() => P.moves.some((m) => m.ply === 1), 8000);
  const first = P.moves.find((m) => m.ply === 1);
  check(w1 >= 0 && first?.turn === 'b' && P.starts[0]?.color === 'black' && P.starts[0]?.engine?.color === 'white', 'máy (Trắng) đi nước đầu ngay sau game:start', `${w1} ms, ${first?.uci}`);
  const early = await emit(P, 'game:move', { gameId: bid, from: 'a7', to: 'a6' });
  check(early.ok, 'người (Đen) đi sau nước của máy');
  await until(() => P.moves.some((m) => m.ply === 3), 8000);
  check(P.moves.map((m) => m.ply).join() === '1,2,3', 'các nước đúng thứ tự lượt: máy 1, người 2, máy 3', P.moves.map((m) => m.ply).join());
  reset(P);
  await emit(P, 'game:resign', { gameId: bid });
  await until(() => P.overs.length > 0, 2000);

  console.log('\n--- Vào lại ván khi đang đến lượt máy');
  reset(P);
  const rj = await emit(P, 'pve:start', { level: 'easy', color: 'black', timeControl: '3+2' });
  const rid = rj.data?.gameId as number;
  gameIds.push(rid);
  const P2 = await connect(token, userId); // tab thứ hai
  const ack = await emit(P2, 'game:rejoin', { gameId: rid });
  check(ack.ok && ack.data?.mode === 'PVE' && ack.data.color === 'black' && ack.data.engine?.level === 'easy', 'game:rejoin trả GameState của ván máy', JSON.stringify(ack.data?.engine));
  const got = await until(() => P2.moves.some((m) => m.ply === 1) && P.moves.some((m) => m.ply === 1), 8000);
  check(got >= 0, 'đang đến lượt máy mà vào lại ván: máy vẫn đi (không bị kẹt), cả hai tab nhận nước đi');
  P2.socket.close();
  await sleep(300);
  reset(P);
  await emit(P, 'game:resign', { gameId: rid });
  await until(() => P.overs.length > 0, 2000);

  console.log('\n--- Hết giờ người chơi (bộ 0.1+0 = 6 giây)');
  reset(P);
  const t = await emit(P, 'pve:start', { level: 'easy', color: 'white', timeControl: '0.1+0' });
  if (!t.ok) {
    check(false, 'pve:start bộ 0.1+0 (chỉ có khi không chạy production)', JSON.stringify(t.error));
  } else {
    gameIds.push(t.data.gameId);
    const to = await until(() => P.overs.length > 0, 12_000);
    const o = P.overs[0];
    check(to >= 0 && o?.reason === 'timeout' && o.winner === 'black' && o.result === '0-1', 'người không đi, hết giờ: máy thắng (timeout, 0-1)', `${to} ms ${JSON.stringify(o)}`);
    check(o?.clocks?.white === 0, 'đồng hồ người = 0');
  }

  console.log('\n--- Cơ sở dữ liệu, lịch sử, Elo');
  await sleep(300);
  const u = await prisma.users.findUniqueOrThrow({ where: { id: userId } });
  check(u.elo === eloBefore && u.wins + u.draws + u.losses === 0, 'Elo và wins/draws/losses của người dùng không đổi sau các ván máy', JSON.stringify({ elo: u.elo, w: u.wins, d: u.draws, l: u.losses }));
  const rh = await prisma.rating_history.count({ where: { game_id: { in: gameIds } } });
  check(rh === 0, 'không có dòng rating_history cho ván máy');
  const row = await prisma.games.findUniqueOrThrow({ where: { id: gameIds[0] } });
  check(row.mode === 'PVE' && row.engine_level === 'EASY' && row.is_rated === false && row.status === 'FINISHED' && row.result === 'BLACK_WIN' && row.white_id === userId && row.black_id === null, 'games: mode PVE, engine_level EASY, không xếp hạng, black_id NULL, kết quả đã lưu');
  const row2 = await prisma.games.findUniqueOrThrow({ where: { id: gameIds[3] } });
  check(row2.mode === 'PVE' && row2.engine_level === 'MEDIUM' && row2.black_id === userId && row2.white_id === null, 'ván người cầm Đen: white_id NULL, mức MEDIUM');
  const moves = await prisma.moves.count({ where: { game_id: gameIds[0] } });
  check(moves >= 4, 'nước đi của cả người và máy đều được lưu', String(moves));

  const hist = await get('/api/games?limit=10', token);
  const items: any[] = hist.body.data.items;
  const easy = items.find((i) => i.id === gameIds[0]);
  check(easy?.mode === 'PVE' && easy.opponent?.username === 'Stockfish (Dễ)' && easy.opponent.isBot === true && easy.opponent.id === null && easy.outcome === 'loss', 'lịch sử: đối thủ "Stockfish (Dễ)", isBot, mode PVE, người thua', JSON.stringify(easy?.opponent));
  check(items.find((i) => i.id === gameIds[3])?.opponent?.username === 'Stockfish (Trung bình)' && items.some((i) => i.opponent?.username === 'Stockfish (Khó)'), 'lịch sử có đủ tên Trung bình và Khó');
  const det = await get(`/api/games/${gameIds[0]}`, token);
  check(det.status === 200 && det.body.data.mode === 'PVE' && det.body.data.black?.username === 'Stockfish (Dễ)' && det.body.data.black.isBot && det.body.data.white.username === name && det.body.data.moves.length >= 4 && det.body.data.pgn.includes('[Black "Stockfish (Dễ)"]'), 'xem lại ván: bên đen là Stockfish (Dễ), có nước đi và PGN');
  const stats = await get('/api/users/me/stats', token);
  check(stats.body.data.games === gameIds.length && stats.body.data.rank === null, 'stats đếm ván máy vào số ván; chưa có hạng xếp hạng', JSON.stringify({ g: stats.body.data.games, r: stats.body.data.rank }));
  const lb = await get('/api/leaderboard?limit=100', token);
  check(!lb.body.data.items.some((i: any) => i.id === userId || /stockfish/i.test(i.username)) && lb.body.data.me.rank === null, 'bảng xếp hạng không có máy và không có người chỉ đấu máy');

  P.socket.close();
}

async function cleanup() {
  if (!userId) return;
  try {
    const games = await prisma.games.findMany({ where: { OR: [{ white_id: userId }, { black_id: userId }] }, select: { id: true } });
    const gids = games.map((g) => g.id);
    await prisma.rating_history.deleteMany({ where: { OR: [{ user_id: userId }, { game_id: { in: gids } }] } });
    await prisma.chat_messages.deleteMany({ where: { game_id: { in: gids } } });
    await prisma.moves.deleteMany({ where: { game_id: { in: gids } } });
    await prisma.games.deleteMany({ where: { id: { in: gids } } });
    await prisma.users.deleteMany({ where: { id: userId } });
  } catch (err) {
    console.error('Không dọn hết được dữ liệu thử (người dùng pve_test_*):', err);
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
