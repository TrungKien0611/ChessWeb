// Kiểm thử vào lại ván, hiện diện (online/offline), bỏ ván và phòng chờ. Cần server đang chạy và đã chạy seed.sql.
// Server và script cùng đọc server/.env, nên hãy đặt giá trị ngắn trước khi chạy cả hai:
//   ABANDON_TIMEOUT_MS=4000   WAITING_GRACE_MS=3000
// Chạy: npm run test:rejoin   (khoảng 30 giây)
import { env } from '../src/config/env';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { prisma } from '../src/utils/prisma';

const API = process.env.API_URL ?? 'http://localhost:4000';
const PASSWORD = 'Rook@2026';
const ABANDON = env.ABANDON_TIMEOUT_MS;
const GRACE = env.WAITING_GRACE_MS;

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
const EVENTS = ['game:start', 'game:state', 'game:move_ok', 'game:over', 'opponent:presence'];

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
const clear = (...cs: Client[]) => cs.forEach((c) => EVENTS.forEach((k) => (c.ev[k].length = 0)));
const dbGame = (id: number) => prisma.games.findUnique({ where: { id } });
const move = (c: Client, gameId: number, from: string, to: string) => emit(c, 'game:move', { gameId, from, to });

/** A (Trắng) tạo phòng, B vào. */
async function startGame(A: Client, B: Client): Promise<number> {
  clear(A, B);
  const created = await emit(A, 'room:create', { timeControl: '3+2', color: 'white' });
  const joined = await emit(B, 'room:join', { code: created.data?.code });
  if (!created.ok || !joined.ok) throw new Error(`Không bắt đầu được ván: ${JSON.stringify([created, joined])}`);
  await waitFor(() => A.ev['game:start'].length > 0 && B.ev['game:start'].length > 0);
  return created.data.gameId;
}

async function main() {
  if (ABANDON > 20_000 || GRACE > 20_000) {
    console.error(`ABANDON_TIMEOUT_MS=${ABANDON}, WAITING_GRACE_MS=${GRACE} quá dài cho bài test. Đặt ABANDON_TIMEOUT_MS=4000 và WAITING_GRACE_MS=3000 trong server/.env rồi chạy lại cả server lẫn script.`);
    process.exit(2);
  }
  console.log(`Server: ${API}  (bỏ ván sau ${ABANDON} ms, giữ phòng chờ ${GRACE} ms)\n`);
  const [tokA, tokB, tokC] = await Promise.all([login('player1@chess.local'), login('player2@chess.local'), login('player3@chess.local')]);
  let A = await connect('player1', tokA);
  const B = await connect('player2', tokB);
  const C = await connect('player3', tokC);

  console.log('--- 1. Mất kết nối giữa ván rồi vào lại');
  let gid = await startGame(A, B);
  check(code(await move(A, gid, 'e2', 'e4')) === 'ok' && code(await move(B, gid, 'e7', 'e5')) === 'ok', 'đi e4, e5');
  const clocksBefore = last(B.ev['game:move_ok']).clocks;
  A.socket.disconnect();
  check(await waitFor(() => B.ev['opponent:presence'].length > 0), 'trắng mất kết nối: đen nhận opponent:presence');
  const off = last(B.ev['opponent:presence']);
  check(off.gameId === gid && off.online === false && off.graceMs === ABANDON, 'presence offline kèm graceMs', JSON.stringify(off));
  await sleep(1200);
  A = await connect('player1', tokA); // socket mới, KHÔNG gửi gì
  check(await waitFor(() => A.ev['game:state'].length > 0), 'kết nối lại: tự nhận game:state (không cần gửi gì)');
  const st = last(A.ev['game:state']);
  check(st.gameId === gid && st.status === 'ACTIVE' && st.color === 'white', 'state: đúng ván, ACTIVE, màu Trắng');
  check(st.moves.length === 2 && st.moves[0].san === 'e4' && st.moves[1].san === 'e5' && st.fen === last(B.ev['game:move_ok']).fen, 'state: đúng số nước và thế cờ', `${st.moves.length} nước`);
  check(st.turn === 'w' && st.clocks.black === clocksBefore.black, 'state: lượt Trắng, đồng hồ Đen đứng yên', JSON.stringify(st.clocks));
  check(st.clocks.white <= clocksBefore.white - 1100, 'đồng hồ Trắng vẫn chạy trong lúc offline', `${clocksBefore.white} -> ${st.clocks.white}`);
  check(st.opponentOnline === true && st.players.black?.username !== undefined, 'state: đối thủ online, có thông tin người chơi');
  check(await waitFor(() => last(B.ev['opponent:presence'] as any[])?.online === true), 'đen nhận presence online khi trắng quay lại');
  const re = await emit(A, 'game:rejoin', { gameId: gid });
  check(re.ok && re.data.fen === st.fen && re.data.moves.length === 2, 'game:rejoin trả đúng GameState trong ack', code(re));
  check(await waitFor(() => A.ev['game:state'].length >= 2), 'game:rejoin cũng phát game:state');
  check(code(await move(A, gid, 'g1', 'f3')) === 'ok', 'sau khi vào lại, đi tiếp được (Nf3)');
  check(await waitFor(() => B.ev['game:move_ok'].length >= 3 && A.ev['game:move_ok'].length >= 1), 'cả hai nhận game:move_ok');

  console.log('\n--- 2. Hai tab cùng tài khoản');
  const A2 = await connect('player1-tab2', tokA);
  check(await waitFor(() => A2.ev['game:state'].length > 0) && last(A2.ev['game:state']).moves.length === 3, 'tab thứ hai nhận game:state');
  check(code(await move(B, gid, 'b8', 'c6')) === 'ok', 'đen đi Nc6');
  check(await waitFor(() => A.ev['game:move_ok'].length >= 2 && A2.ev['game:move_ok'].length >= 1), 'cả hai tab của trắng đều nhận game:move_ok');
  A2.socket.disconnect();
  await sleep(300);
  const before = B.ev['opponent:presence'].length;
  await sleep(ABANDON + 800);
  check(B.ev['opponent:presence'].length === before && (await dbGame(gid))?.status === 'ACTIVE', 'đóng một tab thì chưa tính là offline (tab kia còn mở)');

  console.log('\n--- 3. Người ngoài và lỗi');
  check(code(await emit(C, 'game:rejoin', { gameId: gid })) === 'NOT_YOUR_GAME', 'người ngoài rejoin -> NOT_YOUR_GAME');
  check(code(await emit(C, 'game:rejoin', { gameId: 999999 })) === 'NOT_FOUND', 'ván không tồn tại -> NOT_FOUND');
  check(code(await emit(C, 'game:rejoin', {})) === 'NOT_FOUND', 'không có ván hiện tại, không gửi gameId -> NOT_FOUND');
  check(code(await emit(C, 'game:rejoin', { gameId: -3 })) === 'VALIDATION_ERROR', 'gameId sai kiểu -> VALIDATION_ERROR');
  check(C.ev['game:state'].length === 0, 'người ngoài không nhận game:state');

  console.log('\n--- 4. Vào lại ván đã kết thúc');
  check(code(await emit(B, 'game:resign', { gameId: gid })) === 'ok', 'đen đầu hàng');
  await waitFor(() => A.ev['game:over'].length > 0);
  clear(A);
  const fin = await emit(A, 'game:rejoin', { gameId: gid });
  check(fin.ok && fin.data.status === 'FINISHED' && fin.data.result === '1-0' && fin.data.reason === 'resign', 'rejoin ván đã xong: state FINISHED, 1-0, resign', JSON.stringify(fin.data && { s: fin.data.status, r: fin.data.result }));
  check(await waitFor(() => A.ev['game:over'].length === 1) && last(A.ev['game:over']).reason === 'resign', 'kèm game:over gửi riêng socket đó');

  console.log(`\n--- 5. Offline quá ${ABANDON} ms: xử thua do bỏ ván`);
  gid = await startGame(A, B);
  await move(A, gid, 'd2', 'd4');
  B.socket.disconnect();
  const t0 = Date.now();
  check(await waitFor(() => A.ev['opponent:presence'].length > 0 && last(A.ev['opponent:presence'] as any[]).online === false), 'trắng nhận presence: đen offline');
  check(await waitFor(() => A.ev['game:over'].length > 0, ABANDON + 3000), 'hết hạn: game:over');
  const ab = last(A.ev['game:over']) ?? {};
  const took = Date.now() - t0;
  check(ab.reason === 'abandoned' && ab.result === '1-0' && ab.winner === 'white', 'abandoned: trắng thắng 1-0', JSON.stringify({ r: ab.reason, w: ab.winner }));
  check(took >= ABANDON - 300 && took <= ABANDON + 1500, 'đúng thời hạn cấu hình', `${took} ms`);
  let row = await dbGame(gid);
  check(row?.status === 'FINISHED' && row.result === 'WHITE_WIN' && row.end_reason === 'abandoned' && row.ended_at !== null && !!row.pgn, 'CSDL: FINISHED, WHITE_WIN, abandoned, ended_at, pgn', `${row?.status} ${row?.result} ${row?.end_reason}`);
  const B2 = await connect('player2', tokB);
  check(await waitFor(() => B2.ev['game:state'].length === 0, 500) && (await waitFor(() => B2.ev['game:state'].length === 0, 300)), 'ván đã xong: kết nối lại không bị kéo vào ván (không có game:state)');

  console.log('\n--- 6. Quay lại trước hạn thì không bị xử thua');
  gid = await startGame(A, B2);
  B2.socket.disconnect();
  await sleep(Math.floor(ABANDON / 2));
  const B3 = await connect('player2', tokB);
  await waitFor(() => B3.ev['game:state'].length > 0);
  check(B3.ev['game:state'].length > 0 && last(B3.ev['game:state']).opponentOnline === true, 'quay lại giữa chừng nhận game:state');
  await sleep(ABANDON + 800); // quá hạn tính từ lúc mất kết nối ban đầu
  check((await dbGame(gid))?.status === 'ACTIVE' && A.ev['game:over'].length === 0, `quá ${ABANDON} ms từ lúc ngắt nhưng ván vẫn ACTIVE (hẹn giờ đã hủy)`);
  // trạng thái offline của đối thủ có trong game:state khi mình vào lại
  A.socket.disconnect();
  await waitFor(() => B3.ev['opponent:presence'].length > 0);
  const A3 = await connect('player1', tokA);
  await waitFor(() => A3.ev['game:state'].length > 0);
  await emit(B3, 'game:resign', { gameId: gid });

  console.log(`\n--- 7. Phòng chờ: giữ ${GRACE} ms`);
  const room1 = await emit(A3, 'room:create', { timeControl: '3+2', color: 'white' });
  check(room1.ok, 'tạo phòng chờ', room1.error?.code);
  A3.socket.disconnect();
  await sleep(Math.floor(GRACE / 2));
  clear(B3);
  const A4 = await connect('player1', tokA);
  check(await waitFor(() => A4.ev['game:state'].length > 0), 'quay lại trong thời gian giữ phòng: nhận game:state');
  const w = last(A4.ev['game:state']) ?? {};
  check(w.status === 'WAITING' && w.roomCode === room1.data?.code && w.gameId === room1.data?.gameId, 'state WAITING kèm roomCode đúng', JSON.stringify({ s: w.status, c: w.roomCode }));
  await sleep(GRACE + 500);
  check((await dbGame(room1.data.gameId))?.status === 'WAITING', `quá ${GRACE} ms từ lúc ngắt nhưng phòng vẫn còn (hẹn giờ đã hủy)`);
  const j = await emit(B3, 'room:join', { code: room1.data.code });
  check(j.ok, 'đối thủ vẫn vào được phòng bằng mã', code(j));
  await waitFor(() => A4.ev['game:start'].length > 0);
  await emit(A4, 'game:resign', { gameId: room1.data.gameId });

  const room3 = await emit(A4, 'room:create', { timeControl: '3+2', color: 'white' });
  check(room3.ok && code(await emit(A4, 'room:cancel', {})) === 'ok', 'room:cancel hủy phòng chờ ngay');
  check((await dbGame(room3.data.gameId))?.status === 'ABORTED' && code(await emit(B3, 'room:join', { code: room3.data.code })) === 'NOT_FOUND', 'sau room:cancel: games ABORTED, vào bằng mã -> NOT_FOUND');
  check(code(await emit(A4, 'room:cancel', {})) === 'NOT_FOUND', 'room:cancel khi không có phòng -> NOT_FOUND');

  const room2 = await emit(A4, 'room:create', { timeControl: '3+2', color: 'white' });
  A4.socket.disconnect();
  await sleep(GRACE + 1200);
  row = await dbGame(room2.data.gameId);
  check(row?.status === 'ABORTED' && row.ended_at !== null, `mất kết nối quá ${GRACE} ms: phòng chuyển ABORTED`, row?.status);
  check(code(await emit(B3, 'room:join', { code: room2.data.code })) === 'NOT_FOUND', 'phòng đã hủy: vào bằng mã -> NOT_FOUND');

  for (const c of [A, A2, A3, A4, B, B2, B3, C]) c.socket.close();
  console.log(`\n${total - failed}/${total} đạt${failed ? `, ${failed} LỖI` : ''}`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Script lỗi:', err);
  await prisma.$disconnect();
  process.exit(1);
});
