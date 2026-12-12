// Kiểm thử đồng hồ, kết thúc ván và lưu CSDL. Cần server đang chạy (NODE_ENV khác production) và đã chạy seed.sql.
// Chạy: npm run test:clock   (mất khoảng 20 giây vì có hai ca chờ hết giờ 6 giây)
import { env } from '../src/config/env'; // nạp .env để dùng DATABASE_URL
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { GameSession } from '../src/game/GameSession';
import type { Player } from '../src/game/GameSession';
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
type Client = { socket: Socket; name: string; ev: Record<string, any[]> };
const EVENTS = ['game:start', 'game:move_ok', 'game:move_rejected', 'game:over', 'game:draw_offered', 'game:draw_declined', 'game:draw_cancelled'];

async function login(email: string): Promise<string> {
  const res = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const body = (await res.json()) as any;
  if (!res.ok) throw new Error(`Đăng nhập ${email} thất bại (${res.status}). Đã chạy seed.sql chưa?`);
  return body.data.token;
}

async function connect(name: string, token: string): Promise<Client> {
  const socket = io(API, { auth: { token }, reconnection: false, transports: ['websocket'] });
  const c: Client = { socket, name, ev: Object.fromEntries(EVENTS.map((e) => [e, []])) };
  for (const e of EVENTS) socket.on(e, (p) => c.ev[e].push(p));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (e) => reject(new Error(`${name}: ${e.message}`)));
  });
  return c;
}

const emit = (c: Client, event: string, payload?: unknown): Promise<Ack> =>
  new Promise((resolve) => c.socket.timeout(3000).emit(event, payload, (err: Error | null, ack: Ack) => resolve(err ? { ok: false, error: { code: 'TIMEOUT', message: 'không có ack' } } : ack)));
const code = (a: Ack) => (a.ok ? 'ok' : a.error?.code);
const waitFor = async (cond: () => boolean, ms = 2000) => {
  for (let t = 0; t < ms && !cond(); t += 25) await sleep(25);
  return cond();
};
const last = <T>(a: T[]): T => a[a.length - 1];

/** A tạo phòng cầm Trắng, B vào; trả về gameId. */
async function startGame(A: Client, B: Client, timeControl: string): Promise<number> {
  for (const c of [A, B]) for (const k of EVENTS) c.ev[k].length = 0;
  const created = await emit(A, 'room:create', { timeControl, color: 'white' });
  const joined = await emit(B, 'room:join', { code: created.data?.code });
  if (!created.ok || !joined.ok) throw new Error(`Không bắt đầu được ván: ${JSON.stringify([created, joined])}`);
  await waitFor(() => A.ev['game:start'].length > 0 && B.ev['game:start'].length > 0);
  return created.data.gameId;
}
const move = (c: Client, gameId: number, from: string, to: string) => emit(c, 'game:move', { gameId, from, to });
const dbGame = (id: number) => prisma.games.findUnique({ where: { id }, include: { moves: { orderBy: { ply: 'asc' } } } });

const P = (userId: number, username: string): Player => ({ userId, username, elo: 1200 });

function unitTests() {
  console.log('--- 1. Đồng hồ (kiểm tra GameSession, thời gian giả định)');
  const t0 = 1_000_000;
  const s = new GameSession({ gameId: 1, code: 'ABCDEF', timeControl: '3+2', rated: false, creator: P(1, 'a'), creatorColor: 'white' });
  s.join(P(2, 'b'), t0);
  check(s.turnStartedAt === t0 && s.remaining('white', t0 + 1000) === 179_000, 'đồng hồ bên đi trước chạy từ lúc game:start', `trắng còn ${s.remaining('white', t0 + 1000)}`);
  check(s.remaining('black', t0 + 1000) === 180_000, 'đồng hồ bên kia đứng yên');
  const o1 = s.playMove(1, { from: 'e2', to: 'e4' }, t0 + 5000);
  check(o1.clockAfterMs === 177_000 && o1.timeSpentMs === 5000, 'trừ thời gian đã dùng, cộng 2 giây thưởng (180 - 5 + 2 = 177)', `${o1.clockAfterMs}`);
  check(o1.clocks.black === 180_000, 'sau nước đi, đồng hồ đen bắt đầu chạy từ 180s');
  const o2 = s.playMove(2, { from: 'e7', to: 'e5' }, t0 + 8000);
  check(o2.clockAfterMs === 179_000 && o2.clocks.white === 177_000 - 0 && s.turnStartedAt === t0 + 8000, 'nước của đen: 180 - 3 + 2 = 179; đồng hồ trắng giữ nguyên', JSON.stringify(o2.clocks));
  check(s.isFlagged(t0 + 8000 + 177_000) && !s.isFlagged(t0 + 8000 + 176_999), 'isFlagged đúng ranh giới hết giờ');

  console.log('--- 2. Hết giờ: đối thủ còn đủ quân hay không');
  const mk = (fen: string) => {
    const g = new GameSession({ gameId: 2, code: 'ABCDEF', timeControl: '0.1+0', rated: false, creator: P(1, 'a'), creatorColor: 'white', startFen: fen });
    g.join(P(2, 'b'), t0);
    return g;
  };
  let g = mk('7k/8/8/8/8/8/8/K6R b - - 0 1'); // đen đi, trắng còn xe
  let end = g.timeout(t0 + 6000);
  check(end.result === '1-0' && end.reason === 'timeout' && g.clocks(t0 + 9999).black === 0, 'đen hết giờ, trắng còn xe -> trắng thắng', JSON.stringify(end));
  g = mk('7k/8/8/8/8/8/8/K6N b - - 0 1'); // trắng chỉ còn mã
  end = g.timeout(t0 + 6000);
  check(end.result === '1/2-1/2' && end.winner === null, 'đen hết giờ, trắng chỉ còn K+Mã -> hòa', JSON.stringify(end));
  g = mk('7k/8/8/8/8/8/8/K1N4N b - - 0 1'); // trắng hai mã
  check(g.timeout(t0 + 6000).result === '1-0', 'đen hết giờ, trắng còn hai quân nhẹ -> trắng thắng');
  check(g.status === 'FINISHED' && (() => { try { g.playMove(2, { from: 'h8', to: 'g8' }, t0 + 7000); return false; } catch (e: any) { return e.code === 'GAME_NOT_ACTIVE'; } })(), 'sau khi hết giờ không đi được nữa');
}

async function main() {
  console.log(`Server: ${API}\n`);
  unitTests();

  const [tokA, tokB, tokC] = await Promise.all([login('player1@chess.local'), login('player2@chess.local'), login('player3@chess.local')]);
  const A = await connect('player1', tokA);
  const B = await connect('player2', tokB);
  const C = await connect('player3', tokC);

  console.log('\n--- 3. Hết giờ thật (bộ 0.1+0 = 6 giây) và lưu CSDL');
  let gid = await startGame(A, B, '0.1+0');
  let row = await dbGame(gid);
  check(row?.status === 'ACTIVE' && row.id === gid && row.started_at !== null && row.white_id !== null && row.black_id !== null, 'game:start: bản ghi games ACTIVE, gameId là id của bảng', `status=${row?.status}`);
  check(row?.base_time_ms === 6000 && row?.increment_ms === 0 && row?.turn_started_at !== null, 'base_time_ms=6000, turn_started_at đã ghi');
  const tStart = Date.now();
  check(await waitFor(() => B.ev['game:over'].length > 0, 9000), 'trắng không đi: server tự kết thúc ván khi hết giờ');
  const over = last(B.ev['game:over']) ?? {};
  const elapsed = Date.now() - tStart;
  check(over.result === '0-1' && over.reason === 'timeout' && over.winner === 'black' && over.clocks?.white === 0, 'game:over 0-1, timeout, đen thắng, đồng hồ trắng = 0', JSON.stringify(over));
  check(elapsed >= 5500 && elapsed <= 8000, 'thời điểm hết giờ khoảng 6 giây sau game:start', `${elapsed} ms`);
  check(A.ev['game:over'].length === 1, 'cả hai người đều nhận game:over (đúng một lần)');
  row = await dbGame(gid);
  check(row?.status === 'FINISHED' && row.result === 'BLACK_WIN' && row.end_reason === 'timeout' && row.ended_at !== null && !!row.pgn && row.pgn.includes('0-1'), 'CSDL: FINISHED, BLACK_WIN, timeout, ended_at, pgn', `${row?.status} ${row?.result} ${row?.end_reason}`);
  const late = await move(A, gid, 'e2', 'e4');
  check(code(late) === 'GAME_NOT_ACTIVE', 'sau game:over không nhận thêm nước đi', code(late));
  check((await emit(A, 'game:resign', { gameId: gid })).error?.code === 'GAME_NOT_ACTIVE' && (await emit(B, 'game:offer_draw', { gameId: gid })).error?.code === 'GAME_NOT_ACTIVE', 'sau game:over cũng không đầu hàng/xin hòa được');

  console.log('\n--- 4. Ngắt kết nối giữa ván: ván giữ nguyên, đồng hồ vẫn chạy');
  gid = await startGame(A, B, '0.1+0');
  A.socket.disconnect();
  await sleep(800);
  row = await dbGame(gid);
  check(row?.status === 'ACTIVE', 'trắng ngắt kết nối: ván vẫn ACTIVE, không bị hủy', row?.status);
  check(await waitFor(() => B.ev['game:over'].length > 0, 8000) && ['timeout', 'abandoned'].includes(last(B.ev['game:over']).reason) && last(B.ev['game:over']).winner === 'black', 'trắng ngắt kết nối: ván không treo, kết thúc (hết giờ hoặc bỏ ván, tùy cái nào đến trước) và đen thắng');
  const A2 = await connect('player1', tokA); // kết nối lại bằng socket mới (chưa có vào lại ván)

  console.log('\n--- 5. Giây thưởng và lưu từng nước (bộ 3+2)');
  gid = await startGame(A2, B, '3+2');
  await sleep(600);
  check(code(await move(A2, gid, 'e2', 'e4')) === 'ok', 'trắng đi e4');
  await waitFor(() => B.ev['game:move_ok'].length >= 1);
  let ok1 = B.ev['game:move_ok'][0];
  check(ok1.clocks.white >= 181_000 && ok1.clocks.white <= 181_700, 'đồng hồ trắng = 180s - ~0,6s + 2s', `${ok1.clocks.white}`);
  check(ok1.clocks.black === 180_000 && typeof ok1.serverTime === 'number', 'đồng hồ đen chưa chạy, move_ok có serverTime', `${ok1.clocks.black}`);
  await sleep(300);
  await move(B, gid, 'e7', 'e5');
  await waitFor(() => A2.ev['game:move_ok'].length >= 2);
  const ok2 = last(A2.ev['game:move_ok']);
  check(ok2.clocks.black >= 181_400 && ok2.clocks.black <= 182_000 && ok2.clocks.white === ok1.clocks.white, 'đen: 180s - ~0,3s + 2s; đồng hồ trắng giữ nguyên', JSON.stringify(ok2.clocks));
  row = await dbGame(gid);
  check(row?.moves.length === 2 && row.moves[0].san === 'e4' && row.moves[1].uci === 'e7e5' && row.fen === ok2.fen, 'CSDL: 2 dòng moves, fen của games khớp server', `${row?.moves.length} nước`);
  check(row!.moves[0].clock_after_ms === ok1.clocks.white && row!.moves[0].time_spent_ms >= 400 && row!.white_time_ms === ok2.clocks.white && row!.turn_started_at !== null, 'CSDL: time_spent_ms, clock_after_ms, white_time_ms, turn_started_at');

  console.log('\n--- 6. Đầu hàng');
  const bad = await emit(C, 'game:resign', { gameId: gid });
  check(code(bad) === 'NOT_YOUR_GAME', 'người ngoài không đầu hàng thay được', code(bad));
  check((await emit(A2, 'game:resign', { gameId: gid })).ok, 'trắng đầu hàng');
  await waitFor(() => B.ev['game:over'].length > 0);
  const resignOver = last(B.ev['game:over']);
  check(resignOver.result === '0-1' && resignOver.reason === 'resign' && resignOver.winner === 'black', 'game:over 0-1, resign', JSON.stringify(resignOver));
  row = await dbGame(gid);
  check(row?.result === 'BLACK_WIN' && row.end_reason === 'resign' && !!row.pgn?.includes('1. e4 e5') && row.pgn.includes('0-1') && row.turn_started_at === null, 'CSDL: BLACK_WIN, resign, pgn có "1. e4 e5" và kết quả, turn_started_at = null');

  console.log('\n--- 7. Xin hòa: chấp nhận');
  gid = await startGame(A2, B, '5+0');
  check(code(await emit(C, 'game:offer_draw', { gameId: gid })) === 'NOT_YOUR_GAME', 'người ngoài không xin hòa được');
  check((await emit(A2, 'game:offer_draw', { gameId: gid })).ok, 'trắng xin hòa');
  await waitFor(() => B.ev['game:draw_offered'].length > 0);
  check(B.ev['game:draw_offered'][0]?.by === 'white', 'đen nhận game:draw_offered by=white');
  check(code(await emit(A2, 'game:offer_draw', { gameId: gid })) === 'DRAW_PENDING', 'đang có lời xin hòa thì không xin thêm');
  check(code(await emit(A2, 'game:accept_draw', { gameId: gid })) === 'NO_DRAW_OFFER', 'không tự chấp nhận lời xin hòa của chính mình');
  check((await emit(B, 'game:accept_draw', { gameId: gid })).ok, 'đen chấp nhận hòa');
  await waitFor(() => A2.ev['game:over'].length > 0);
  const drawOver = last(A2.ev['game:over']);
  check(drawOver.result === '1/2-1/2' && drawOver.reason === 'agreement' && drawOver.winner === null, 'game:over 1/2-1/2, agreement', JSON.stringify(drawOver));
  row = await dbGame(gid);
  check(row?.result === 'DRAW' && row.end_reason === 'agreement' && !!row.pgn?.includes('1/2-1/2'), 'CSDL: DRAW, agreement, pgn');

  console.log('\n--- 8. Xin hòa: từ chối, giới hạn mỗi nước một lần, tự hủy khi có nước đi');
  gid = await startGame(A2, B, '5+0');
  await emit(A2, 'game:offer_draw', { gameId: gid });
  await waitFor(() => B.ev['game:draw_offered'].length > 0);
  check((await emit(B, 'game:decline_draw', { gameId: gid })).ok, 'đen từ chối hòa');
  await waitFor(() => A2.ev['game:draw_declined'].length > 0);
  check(A2.ev['game:draw_declined'][0]?.by === 'black', 'trắng nhận game:draw_declined by=black');
  check(code(await emit(A2, 'game:offer_draw', { gameId: gid })) === 'DRAW_OFFER_LIMIT', 'trắng không xin lại ở cùng nước', 'DRAW_OFFER_LIMIT');
  await move(A2, gid, 'e2', 'e4');
  check((await emit(B, 'game:offer_draw', { gameId: gid })).ok, 'sau khi có nước đi, đen xin hòa được');
  await move(B, gid, 'e7', 'e5'); // nước đi của đen làm lời xin hòa hết hiệu lực
  await waitFor(() => A2.ev['game:draw_cancelled'].length > 0);
  check(A2.ev['game:draw_cancelled'].length === 1, 'có nước đi thì lời xin hòa tự hủy (game:draw_cancelled)');
  check(code(await emit(A2, 'game:accept_draw', { gameId: gid })) === 'NO_DRAW_OFFER', 'lời xin hòa đã hủy thì không chấp nhận được');
  check((await emit(A2, 'game:offer_draw', { gameId: gid })).ok, 'trắng xin hòa lại ở nước mới');
  await emit(A2, 'game:resign', { gameId: gid });
  await waitFor(() => B.ev['game:over'].length > 0);

  console.log('\n--- 9. Chiếu hết (fool\'s mate) và lưu CSDL');
  gid = await startGame(A2, B, '5+0');
  for (const [c, f, t] of [[A2, 'f2', 'f3'], [B, 'e7', 'e5'], [A2, 'g2', 'g4'], [B, 'd8', 'h4']] as const) await move(c, gid, f, t);
  await waitFor(() => A2.ev['game:over'].length > 0);
  const mate = last(A2.ev['game:over']);
  check(mate?.result === '0-1' && mate.reason === 'checkmate' && mate.winner === 'black', 'game:over 0-1, checkmate', JSON.stringify(mate));
  const lastOk = last(B.ev['game:move_ok']);
  check(lastOk.isGameOver === true && lastOk.gameOverReason === 'checkmate' && lastOk.clocks !== null, 'game:move_ok cuối có isGameOver và clocks');
  row = await dbGame(gid);
  check(row?.moves.length === 4 && row.result === 'BLACK_WIN' && row.end_reason === 'checkmate' && !!row.pgn?.includes('Qh4#') && row.pgn.includes('0-1') && row.ended_at !== null, 'CSDL: 4 nước, BLACK_WIN, checkmate, pgn có Qh4#', `${row?.moves.length} nước`);
  check(code(await move(A2, gid, 'a2', 'a3')) === 'GAME_NOT_ACTIVE', 'sau chiếu hết không đi được nữa');
  check(last(A2.ev['game:move_rejected'])?.code === 'GAME_NOT_ACTIVE', 'người trong ván nhận game:move_rejected GAME_NOT_ACTIVE');

  console.log('\n--- 10. Hủy phòng chờ ghi vào CSDL');
  const room = await emit(C, 'room:create', { timeControl: '10+0', color: 'random' });
  row = await dbGame(room.data.gameId);
  check(row?.status === 'WAITING' && row.room_code === room.data.code && (row.white_id !== null) !== (row.black_id !== null), 'tạo phòng: games WAITING có mã phòng, mới có một người chơi');
  C.socket.disconnect();
  await sleep(env.WAITING_GRACE_MS + 700); // phòng chờ được giữ WAITING_GRACE_MS sau khi chủ phòng mất kết nối
  row = await dbGame(room.data.gameId);
  check(row?.status === 'ABORTED' && row.ended_at !== null, 'người tạo ngắt kết nối quá hạn giữ phòng: phòng chờ chuyển ABORTED', row?.status);

  for (const c of [A, A2, B, C]) c.socket.close();
  console.log(`\n${total - failed}/${total} đạt${failed ? `, ${failed} LỖI` : ''}`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Script lỗi:', err);
  await prisma.$disconnect();
  process.exit(1);
});
