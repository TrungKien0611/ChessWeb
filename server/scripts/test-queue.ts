// Kiểm thử ghép nhanh và chat trong ván. Cần server đang chạy và đã chạy seed.sql (player1..player3).
// Chạy: npm run test:queue   (khoảng 25 giây, trong đó ~10 giây chờ hết khung giới hạn tần suất chat)
import '../src/config/env';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { GameSession } from '../src/game/GameSession';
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
const EVENTS = ['game:start', 'game:state', 'queue:waiting', 'queue:left', 'chat:message'];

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

async function main() {
  console.log(`Server: ${API}\n`);
  const [tokA, tokB, tokC] = await Promise.all([login('player1@chess.local'), login('player2@chess.local'), login('player3@chess.local')]);
  const A = await connect('player1', tokA);
  let B = await connect('player2', tokB);
  const C = await connect('player3', tokC);

  console.log('--- 1. Hàng chờ ghép nhanh');
  const a1 = await emit(A, 'queue:join', { timeControl: '3+2' });
  check(a1.ok && a1.data.matched === false && a1.data.timeControl === '3+2', 'A vào hàng chờ 3+2: chưa có đối thủ', JSON.stringify(a1));
  check(await waitFor(() => A.ev['queue:waiting'].length === 1) && A.ev['queue:waiting'][0].timeControl === '3+2', 'A nhận queue:waiting');
  check(code(await emit(A, 'queue:join', { timeControl: '3+2' })) === 'ALREADY_IN_QUEUE', 'A vào hàng chờ lần nữa -> ALREADY_IN_QUEUE');
  check(code(await emit(A, 'room:create', { timeControl: '3+2' })) === 'ALREADY_IN_QUEUE', 'A đang chờ ghép nhanh mà tạo phòng riêng -> ALREADY_IN_QUEUE');
  check(code(await emit(A, 'queue:join', { timeControl: '9+9' })) === 'VALIDATION_ERROR', 'bộ thời gian sai -> VALIDATION_ERROR');

  const b1 = await emit(B, 'queue:join', { timeControl: '5+0' });
  await sleep(700);
  check(b1.ok && b1.data.matched === false && A.ev['game:start'].length === 0 && B.ev['game:start'].length === 0, 'B vào hàng chờ 5+0 (khác bộ thời gian): không ghép với A');
  const bl = await emit(B, 'queue:leave');
  check(bl.ok && bl.data.left === true && (await waitFor(() => B.ev['queue:left'].length === 1)) && B.ev['queue:left'][0].reason === 'left', 'B rời hàng chờ: left=true và nhận queue:left');
  check((await emit(B, 'queue:leave')).data?.left === false, 'rời hàng chờ khi không ở trong đó: left=false, không lỗi');

  const c1 = await emit(C, 'queue:join', { timeControl: '3+2' });
  check(c1.ok && c1.data.matched === true, 'C vào hàng chờ 3+2: ghép được ngay với A', JSON.stringify(c1));
  check(await waitFor(() => A.ev['game:start'].length === 1 && C.ev['game:start'].length === 1), 'cả A và C nhận game:start');
  const sa = A.ev['game:start'][0];
  const sc = C.ev['game:start'][0];
  const gid = sa.gameId;
  check(sa.gameId === sc.gameId && sa.color !== sc.color && ['white', 'black'].includes(sa.color), 'cùng một ván, hai màu khác nhau', `${sa.color}/${sc.color}`);
  check(sa.timeControl === '3+2' && sa.rated === true && sa.status === 'ACTIVE' && sa.players.white && sa.players.black, 'ván 3+2, rated, ACTIVE, đủ hai người chơi');
  const row = await prisma.games.findUnique({ where: { id: gid } });
  check(row?.status === 'ACTIVE' && row.is_rated === true, 'CSDL: games ACTIVE, is_rated = true', `${row?.status} ${row?.is_rated}`);
  const white = sa.color === 'white' ? A : C;
  check((await emit(white, 'game:move', { gameId: gid, from: 'e2', to: 'e4' })).ok, 'ván ghép nhanh đi được nước đầu (e4)');

  check(code(await emit(A, 'queue:join', { timeControl: '3+2' })) === 'ALREADY_IN_GAME', 'đang có ván mà vào hàng chờ -> ALREADY_IN_GAME');

  const room = await emit(B, 'room:create', { timeControl: '3+2' });
  check(room.ok, 'B (không ở hàng chờ) tạo phòng riêng được');
  check(code(await emit(B, 'queue:join', { timeControl: '3+2' })) === 'ALREADY_IN_GAME', 'B đang có phòng chờ mà vào hàng chờ -> ALREADY_IN_GAME');
  check(code(await emit(B, 'chat:send', { gameId: room.data.gameId, text: 'alo' })) === 'GAME_NOT_ACTIVE', 'chat trong phòng chưa có đối thủ -> GAME_NOT_ACTIVE');
  await emit(B, 'room:cancel', {});

  console.log('\n--- 2. Mất hết socket thì tự rời hàng chờ');
  await emit(B, 'queue:join', { timeControl: '10+0' });
  B.socket.disconnect();
  await sleep(400);
  B = await connect('player2', tokB);
  const b2 = await emit(B, 'queue:join', { timeControl: '10+0' });
  check(b2.ok && b2.data.matched === false, 'B ngắt kết nối rồi vào lại hàng chờ: không bị ALREADY_IN_QUEUE (đã tự rời)', code(b2));
  await emit(B, 'queue:leave');

  console.log('\n--- 3. Chat trong ván');
  const m1 = await emit(A, 'chat:send', { gameId: gid, text: '  xin chào  ' });
  check(m1.ok, 'người trong ván gửi chat được');
  check(await waitFor(() => A.ev['chat:message'].length === 1 && C.ev['chat:message'].length === 1), 'cả hai nhận chat:message');
  const cm = C.ev['chat:message'][0];
  check(cm.gameId === gid && cm.from.id === sa.players[sa.color].id && cm.from.username === 'player1' && cm.text === 'xin chào' && typeof cm.at === 'number', 'chat:message đúng người gửi, text đã cắt khoảng trắng', JSON.stringify(cm));
  check(code(await emit(B, 'chat:send', { gameId: gid, text: 'chen ngang' })) === 'NOT_YOUR_GAME' && B.ev['chat:message'].length === 0, 'người ngoài gửi chat -> NOT_YOUR_GAME, không ai nhận');
  check(code(await emit(B, 'chat:send', { gameId: 999999, text: 'x' })) === 'NOT_FOUND', 'ván không tồn tại -> NOT_FOUND');
  check(code(await emit(A, 'chat:send', { gameId: gid, text: 'a'.repeat(201) })) === 'VALIDATION_ERROR', 'tin 201 ký tự -> VALIDATION_ERROR');
  check((await emit(A, 'chat:send', { gameId: gid, text: 'a'.repeat(200) })).ok, 'tin đúng 200 ký tự gửi được');
  check(code(await emit(A, 'chat:send', { gameId: gid, text: '    ' })) === 'VALIDATION_ERROR', 'tin toàn khoảng trắng -> VALIDATION_ERROR');
  const before = C.ev['chat:message'].length;
  check((await emit(A, 'chat:send', { gameId: gid, text: 'a\u0000b\nc‮d' })).ok && (await waitFor(() => C.ev['chat:message'].length === before + 1)) && last(C.ev['chat:message']).text === 'ab cd', 'ký tự điều khiển bị bỏ, xuống dòng thành dấu cách', JSON.stringify(last(C.ev['chat:message']).text));
  console.log('   ...chờ 10,5 giây cho hết khung giới hạn tần suất');
  await sleep(10_500);

  const got0 = A.ev['chat:message'].length;
  check(code(await emit(A, 'chat:send', { gameId: gid, text: '\u0000\u0007' })) === 'VALIDATION_ERROR', 'tin chỉ gồm ký tự điều khiển -> VALIDATION_ERROR');
  await sleep(10_500);
  const codes: (string | undefined)[] = [];
  for (let i = 1; i <= 7; i++) codes.push(code(await emit(C, 'chat:send', { gameId: gid, text: `spam ${i}` })));
  check(codes.slice(0, 5).every((c) => c === 'ok') && codes[5] === 'RATE_LIMITED' && codes[6] === 'RATE_LIMITED', 'spam: 5 tin đầu qua, tin thứ 6 và 7 bị RATE_LIMITED', codes.join(','));
  await sleep(300);
  check(A.ev['chat:message'].length - got0 === 5, 'chỉ 5 tin spam được phát đi (tin bị chặn không phát)', `${A.ev['chat:message'].length - got0}`);
  check(code(await emit(A, 'chat:send', { gameId: gid, text: 'tôi vẫn gửi được' })) === 'ok', 'giới hạn tính riêng từng người: A vẫn gửi được khi C bị chặn');

  console.log('\n--- 4. Lịch sử chat khi vào lại ván');
  const expected = A.ev['chat:message'].map((m: any) => m.text);
  A.socket.disconnect();
  await sleep(300);
  const A2 = await connect('player1', tokA);
  check(await waitFor(() => A2.ev['game:state'].length > 0), 'A kết nối lại: nhận game:state');
  const hist = last(A2.ev['game:state']).chat as any[];
  check(Array.isArray(hist) && hist.length === expected.length && hist.every((m, i) => m.text === expected[i] && m.from.username && m.at), `game:state chứa đủ ${expected.length} tin chat đúng thứ tự`, `${hist?.length}`);
  const gs = new GameSession({ gameId: 1, code: 'ABCDEF', timeControl: '3+2', rated: false, creator: { userId: 1, username: 'x', elo: 1200 }, creatorColor: 'white' });
  for (let i = 0; i < 60; i++) gs.addChat(1, `m${i}`, i);
  check(gs.chat.length === 50 && gs.chat[0].text === 'm10' && gs.chat[49].text === 'm59', 'bộ nhớ chỉ giữ 50 tin gần nhất');

  await emit(A2, 'game:resign', { gameId: gid });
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
