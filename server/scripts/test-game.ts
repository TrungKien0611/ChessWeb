import { env } from '../src/config/env'; // WAITING_GRACE_MS: phòng chờ được giữ thêm một lúc sau khi chủ phòng ngắt kết nối
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { GameSession } from '../src/game/GameSession';
import type { Color, Player } from '../src/game/GameSession';

const API = process.env.API_URL ?? 'http://localhost:4000';
const PASSWORD = 'Rook@2026';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let total = 0;
let failed = 0;
const check = (ok: boolean, label: string, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  -> ${detail}` : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Ack = { ok: boolean; data?: any; error?: { code: string; message: string } };
type Client = { socket: Socket; name: string; start: any[]; moveOk: any[]; rejected: any[] };

async function login(email: string): Promise<string> {
  const res = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const body = (await res.json()) as any;
  if (!res.ok) throw new Error(`Đăng nhập ${email} thất bại (${res.status}): ${body?.error?.message}. Đã chạy seed.sql chưa?`);
  return body.data.token;
}

async function connect(name: string, token: string): Promise<Client> {
  const socket = io(API, { auth: { token }, reconnection: false, transports: ['websocket'] });
  const c: Client = { socket, name, start: [], moveOk: [], rejected: [] };
  socket.on('game:start', (p) => c.start.push(p));
  socket.on('game:move_ok', (p) => c.moveOk.push(p));
  socket.on('game:move_rejected', (p) => c.rejected.push(p));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (e) => reject(new Error(`${name}: ${e.message}`)));
  });
  return c;
}

const emit = (c: Client, event: string, payload?: unknown): Promise<Ack> =>
  new Promise((resolve) => c.socket.timeout(3000).emit(event, payload, (err: Error | null, ack: Ack) => resolve(err ? { ok: false, error: { code: 'TIMEOUT', message: 'không có ack' } } : ack)));

const waitFor = async (cond: () => boolean, ms = 2000) => {
  for (let t = 0; t < ms && !cond(); t += 25) await sleep(25);
  return cond();
};
const code = (a: Ack) => (a.ok ? 'ok' : a.error?.code);

async function main() {
  console.log(`Server: ${API}\n`);
  const [tokA, tokB, tokC] = await Promise.all([login('player1@chess.local'), login('player2@chess.local'), login('player3@chess.local')]);
  const A = await connect('player1', tokA);
  const B = await connect('player2', tokB);
  let C = await connect('player3', tokC);

  console.log('--- 1. Tạo phòng và vào phòng');
  const created = await emit(A, 'room:create', { timeControl: '5+0', color: 'white' });
  check(created.ok && /^[A-HJ-NP-Z2-9]{6}$/.test(created.data?.code) && Number.isInteger(created.data?.gameId), 'room:create trả gameId và mã 6 ký tự dễ đọc', JSON.stringify(created.data));
  const { code: roomCode, gameId } = created.data;
  check(code(await emit(A, 'room:create', { timeControl: '5+0' })) === 'ALREADY_IN_GAME', 'tạo phòng khi đang có phòng khác -> ALREADY_IN_GAME');
  check(code(await emit(B, 'room:join', { code: 'ZZZZZZ' })) === 'NOT_FOUND', 'vào phòng không tồn tại -> NOT_FOUND');
  check(code(await emit(B, 'room:join', { code: 'abc' })) === 'VALIDATION_ERROR', 'mã phòng sai định dạng -> VALIDATION_ERROR');
  check(code(await emit(A, 'room:join', { code: roomCode })) === 'CANNOT_JOIN_OWN_ROOM', 'vào phòng của chính mình -> CANNOT_JOIN_OWN_ROOM');
  const joined = await emit(B, 'room:join', { code: roomCode.toLowerCase() });
  check(joined.ok && joined.data?.gameId === gameId, 'room:join (mã viết thường vẫn nhận) trả gameId', JSON.stringify(joined.data));
  check(await waitFor(() => A.start.length === 1 && B.start.length === 1), 'cả hai nhận game:start');
  const sa = A.start[0];
  const sb = B.start[0];
  check(sa?.color === 'white' && sb?.color === 'black', 'game:start: màu của từng người', `A=${sa?.color}, B=${sb?.color}`);
  check(sa?.fen === START_FEN && sa?.turn === 'w' && sa?.status === 'ACTIVE' && sa?.moves.length === 0, 'game:start: fen ban đầu, lượt Trắng, ACTIVE');
  check(sa?.players.white.username === 'player1' && sa?.players.black.username === 'player2' && sb?.gameId === gameId, 'game:start: tên hai bên và gameId');
  check(code(await emit(C, 'room:join', { code: roomCode })) === 'ROOM_FULL', 'vào phòng đã đầy -> ROOM_FULL');

  console.log('--- 2. Mỗi người tối đa 1 ván; phòng chờ bị hủy sau thời gian giữ phòng khi người tạo ngắt kết nối');
  const c1 = await emit(C, 'room:create', { timeControl: '3+2' });
  check(c1.ok, 'player3 tạo phòng không chọn màu (mặc định ngẫu nhiên)', JSON.stringify(c1.data));
  check(code(await emit(B, 'room:join', { code: c1.data.code })) === 'ALREADY_IN_GAME', 'vào phòng khi đang có ván khác -> ALREADY_IN_GAME');
  C.socket.close();
  await sleep(env.WAITING_GRACE_MS + 400);
  C = await connect('player3', tokC);
  check(code(await emit(C, 'room:join', { code: c1.data.code })) === 'NOT_FOUND', 'phòng chờ đã bị hủy khi người tạo ngắt kết nối -> NOT_FOUND');
  const c2 = await emit(C, 'room:create', { timeControl: '10+0', color: 'black' });
  check(c2.ok, 'player3 tạo phòng mới được (không còn bị ALREADY_IN_GAME)');

  console.log('--- 3. Đi nước đúng (Fool\'s mate: f3 e5 g4 Qh4#) xen kẽ các trường hợp sai');
  let r = await emit(A, 'game:move', { gameId, from: 'f2', to: 'f3' });
  check(r.ok && r.data?.ply === 1, 'Trắng đi f2f3', JSON.stringify(r.data));
  check(await waitFor(() => A.moveOk.length === 1 && B.moveOk.length === 1), 'cả hai nhận game:move_ok');
  const m1 = B.moveOk[0];
  check(m1?.san === 'f3' && m1?.uci === 'f2f3' && m1?.turn === 'b' && m1?.fen === 'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1' && m1?.isCheck === false && m1?.isGameOver === false, 'game:move_ok: san, uci, fen mới, lượt kế, isCheck/isGameOver', JSON.stringify({ san: m1?.san, uci: m1?.uci, turn: m1?.turn }));

  r = await emit(A, 'game:move', { gameId, from: 'g2', to: 'g4' });
  check(code(r) === 'NOT_YOUR_TURN', 'đi sai lượt -> NOT_YOUR_TURN');
  check(await waitFor(() => A.rejected.length === 1), 'người đi sai nhận game:move_rejected');
  check(A.rejected[0]?.code === 'NOT_YOUR_TURN' && A.rejected[0]?.fen === m1?.fen && B.rejected.length === 0, 'move_rejected có mã lỗi và fen hiện tại, chỉ gửi cho người đi sai');

  check(code(await emit(B, 'game:move', { gameId, from: 'e7', to: 'e3' })) === 'ILLEGAL_MOVE', 'nước không hợp lệ (e7e3) -> ILLEGAL_MOVE');
  check(code(await emit(B, 'game:move', { gameId, from: 'e4', to: 'e5' })) === 'ILLEGAL_MOVE', 'đi từ ô trống -> ILLEGAL_MOVE');
  check(code(await emit(B, 'game:move', { gameId, from: 'b1', to: 'c3' })) === 'ILLEGAL_MOVE', 'đi quân của đối thủ -> ILLEGAL_MOVE');
  check(code(await emit(B, 'game:move', { gameId, from: 'e7', to: 'e5', promotion: 'q' })) === 'ILLEGAL_MOVE', 'gửi promotion cho nước không phải phong cấp -> ILLEGAL_MOVE');
  check(B.rejected.length === 4 && B.rejected.every((x) => x.code === 'ILLEGAL_MOVE'), 'mỗi nước sai đều có game:move_rejected (ILLEGAL_MOVE)');

  r = await emit(C, 'game:move', { gameId, from: 'e7', to: 'e5' });
  check(code(r) === 'NOT_YOUR_GAME', 'người ngoài đi thay -> NOT_YOUR_GAME');
  await sleep(200);
  check(C.rejected.length === 0, 'người ngoài không nhận game:move_rejected (không lộ thế cờ)');
  check(code(await emit(C, 'game:move', { gameId: 999999, from: 'e7', to: 'e5' })) === 'NOT_FOUND', 'gameId không tồn tại -> NOT_FOUND');
  check(code(await emit(B, 'game:move', { gameId, from: 'e9', to: 'e5' })) === 'VALIDATION_ERROR', 'payload sai (ô e9) -> VALIDATION_ERROR');

  r = await emit(B, 'game:move', { gameId, from: 'e7', to: 'e5' });
  check(r.ok && r.data?.ply === 2, 'Đen đi e7e5');
  r = await emit(A, 'game:move', { gameId, from: 'g2', to: 'g4' });
  check(r.ok && r.data?.ply === 3, 'Trắng đi g2g4');

  const spy = await connect('player1-tab2', tokA); // tab thứ hai của player1 vào giữa ván
  r = await emit(B, 'game:move', { gameId, from: 'd8', to: 'h4' });
  check(r.ok && r.data?.ply === 4, 'Đen đi d8h4 (chiếu hết)');
  check(await waitFor(() => A.moveOk.length === 4 && B.moveOk.length === 4), 'cả hai nhận game:move_ok');
  const m4 = A.moveOk[3];
  check(m4?.san === 'Qh4#' && m4?.isCheck === true && m4?.isGameOver === true && m4?.gameOverReason === 'checkmate', 'nước chiếu hết: isCheck, isGameOver, gameOverReason = checkmate', JSON.stringify({ san: m4?.san, isCheck: m4?.isCheck, isGameOver: m4?.isGameOver, reason: m4?.gameOverReason }));
  check(await waitFor(() => spy.moveOk.length === 1), 'tab thứ hai của người chơi (kết nối giữa ván) cũng nhận game:move_ok');
  check(code(await emit(A, 'game:move', { gameId, from: 'a2', to: 'a3' })) === 'GAME_NOT_ACTIVE', 'đi tiếp sau khi ván kết thúc -> GAME_NOT_ACTIVE');
  const fresh = await emit(A, 'room:create', { timeControl: '3+2' });
  check(fresh.ok, 'ván đã kết thúc thì người chơi tạo phòng mới được');

  console.log('--- 4. Phong cấp (kiểm thử GameSession trực tiếp)');
  const p1: Player = { userId: 1, username: 'a', elo: 1200 };
  const p2: Player = { userId: 2, username: 'b', elo: 1200 };
  const promo = (fen: string) => {
    const s = new GameSession({ gameId: 1, code: 'ABCDEF', timeControl: '5+0', rated: false, creator: p1, creatorColor: 'white' as Color, startFen: fen });
    s.join(p2);
    return s;
  };
  const FEN_PROMO = '7k/P7/8/8/8/8/8/K7 w - - 0 1';
  const tryMove = (s: GameSession, uid: number, m: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
    try {
      return s.playMove(uid, m);
    } catch (e: any) {
      return e.code as string;
    }
  };
  check(tryMove(promo(FEN_PROMO), 1, { from: 'a7', to: 'a8' }) === 'ILLEGAL_MOVE', 'tốt lên hàng cuối mà không chọn quân -> ILLEGAL_MOVE');
  const q = tryMove(promo(FEN_PROMO), 1, { from: 'a7', to: 'a8', promotion: 'q' });
  check(typeof q === 'object' && q.move.san === 'a8=Q+' && q.move.uci === 'a7a8q' && q.isCheck, 'phong Hậu: san a8=Q+, uci a7a8q, isCheck', typeof q === 'object' ? `${q.move.san} ${q.move.uci}` : q);
  const n = tryMove(promo(FEN_PROMO), 1, { from: 'a7', to: 'a8', promotion: 'n' });
  check(typeof n === 'object' && n.move.uci === 'a7a8n', 'phong Mã (underpromotion): uci a7a8n', typeof n === 'object' ? n.move.san : n);

  console.log('--- 5. Lý do kết thúc ván (kiểm thử GameSession trực tiếp)');
  const overAfter = (fen: string, moves: [string, string][]) => {
    const s = promo(fen);
    let last: any;
    moves.forEach(([from, to], i) => (last = tryMove(s, i % 2 === 0 ? 1 : 2, { from, to })));
    return { last, status: s.status };
  };
  const stale = overAfter('k7/8/1K6/2Q5/8/8/8/8 w - - 0 1', [['c5', 'c7']]);
  check(stale.last?.isGameOver && stale.last?.gameOverReason === 'stalemate' && !stale.last?.isCheck && stale.status === 'FINISHED', 'hết nước đi không bị chiếu -> stalemate, status FINISHED');
  const insuf = overAfter('7k/8/8/8/8/8/n7/K7 w - - 0 1', [['a1', 'a2']]);
  check(insuf.last?.gameOverReason === 'insufficient_material', 'vua ăn quân cuối -> insufficient_material');
  const fifty = overAfter('7k/8/8/8/8/8/8/K6R w - - 99 80', [['h1', 'g1']]);
  check(fifty.last?.gameOverReason === 'fifty_move', 'đủ 100 nước nửa không bắt quân/đi tốt -> fifty_move');
  const rep: [string, string][] = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
  const three = overAfter(START_FEN, [...rep, ...rep]);
  check(three.last?.gameOverReason === 'threefold', 'lặp lại thế cờ lần thứ 3 -> threefold', three.last?.gameOverReason ?? String(three.last));
  const notOver = overAfter(START_FEN, [['e2', 'e4']]);
  check(notOver.last?.isGameOver === false && notOver.last?.gameOverReason === undefined && notOver.status === 'ACTIVE', 'ván chưa kết thúc: không có gameOverReason, vẫn ACTIVE');

  for (const c of [A, B, C, spy]) c.socket.close();
  await sleep(300);
  console.log(`\nKết quả: ${total - failed}/${total} đạt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('\nLỖI KHÔNG BẮT ĐƯỢC:', e instanceof Error ? e.message : e);
  console.error('Nếu báo ALREADY_IN_GAME từ lần chạy trước bị dừng giữa chừng: khởi động lại server (ván nằm trong bộ nhớ).');
  process.exit(1);
});
