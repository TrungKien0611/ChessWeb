/**
 * Bot đo độ trễ / tải cho ChessWeb (không giao diện).
 * Chạy:  cd server && npm run loadtest -- --games=10 --moves=20
 * Mỗi cặp bot loadbot_<n> tạo phòng, chơi nước hợp lệ ngẫu nhiên, đo thời gian từ lúc gửi game:move đến lúc nhận game:move_ok.
 * Chỉ dùng tài khoản loadbot_*; tuyệt đối không dùng tài khoản admin hay player1-3.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

// socket.io-client và chess.js nằm trong server/node_modules nên nạp từ đó (không cài thêm thư viện)
const req = createRequire(path.resolve(__dirname, '../../server/package.json'));
const { io } = req('socket.io-client') as typeof import('socket.io-client');
const { Chess } = req('chess.js') as typeof import('chess.js');
type Socket = import('socket.io-client').Socket;

// ---------- Tham số dòng lệnh ----------
const args = Object.fromEntries(
  process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => {
    const [k, v] = a.slice(2).split('=');
    return [k, v ?? 'true'];
  }),
);
const GAMES = Number(args.games ?? 10);
const MOVES = Number(args.moves ?? 20); // tổng số nước (ply) mỗi ván, sau đó bên tạo phòng xin thua để kết thúc ván
const URL = String(args.url ?? 'http://localhost:4000').replace(/\/$/, '');
const TIME_CONTROL = String(args.timecontrol ?? '5+0');
const RAMP_MS = args.ramp ? (args.ramp === 'true' ? 500 : Number(args.ramp)) : 0; // mỗi ván bắt đầu cách nhau RAMP_MS
const CHURN = Boolean(args.churn); // ~1/3 số ván: một bot ngắt kết nối giữa ván rồi game:rejoin
const MOVE_TIMEOUT_MS = 8000;
const PASSWORD = 'LoadBot@2026';
const RESULT_DIR = path.resolve(__dirname, 'results');

if (!Number.isInteger(GAMES) || GAMES < 1 || GAMES > 200 || !Number.isInteger(MOVES) || MOVES < 2) {
  console.error('Tham số không hợp lệ: --games=1..200, --moves>=2');
  process.exit(1);
}
if (!['3+2', '5+0', '10+0'].includes(TIME_CONTROL)) {
  console.error('--timecontrol phải là 3+2, 5+0 hoặc 10+0');
  process.exit(1);
}

// ---------- Số liệu ----------
const latencies: number[] = [];
const samples: { game: number; bot: string; ply: number; ms: number; result: string }[] = [];
const rejoinMs: number[] = [];
const stat = { ok: 0, rejected: 0, error: 0, connErrors: 0, completed: 0, failed: 0, rejoinFail: 0 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (sorted: number[], p: number) => (sorted.length ? sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] : 0);

// ---------- Tài khoản bot ----------
type Account = { name: string; email: string; token: string };
const tokenFile = path.join(RESULT_DIR, '.tokens.json'); // lưu token để khỏi đăng nhập lại (đăng nhập bị giới hạn 10 lần/phút/IP)
let tokenCache: Record<string, string> = {};
try {
  tokenCache = JSON.parse(fs.readFileSync(tokenFile, 'utf8'));
} catch {
  /* chưa có cache */
}
const tokenValid = (t?: string) => {
  if (!t) return false;
  try {
    const exp = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).exp as number;
    return exp * 1000 > Date.now() + 3600_000;
  } catch {
    return false;
  }
};

async function post(p: string, body: unknown) {
  const res = await fetch(URL + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}

/** Chặn tuyệt đối tài khoản không phải bot thường. */
function assertBot(u: any, name: string) {
  if (u?.role !== 'PLAYER' || u?.username !== name || !/^loadbot_\d+$/.test(name)) {
    throw new Error(`Từ chối: ${name} không phải tài khoản bot thường (role=${u?.role}). Dừng để không đụng tài khoản thật.`);
  }
}

async function getAccount(n: number): Promise<Account> {
  const name = `loadbot_${n}`;
  const email = `${name}@loadtest.local`;
  if (tokenValid(tokenCache[name])) return { name, email, token: tokenCache[name] };
  const reg = await post('/api/auth/register', { username: name, email, password: PASSWORD });
  if (reg.status === 201 || reg.status === 200) {
    assertBot(reg.body.data.user, name);
    tokenCache[name] = reg.body.data.token;
    return { name, email, token: reg.body.data.token };
  }
  if (reg.status !== 409) throw new Error(`Đăng ký ${name} lỗi ${reg.status}: ${reg.body?.error?.message}`);
  // Đã tồn tại: đăng nhập, nếu bị 429 thì chờ hết cửa sổ 1 phút rồi thử lại
  for (let i = 0; i < 12; i++) {
    const r = await post('/api/auth/login', { email, password: PASSWORD });
    if (r.status === 429) {
      console.log(`  (đăng nhập bị giới hạn tốc độ, chờ 15s rồi thử lại — ${name})`);
      await sleep(15_000);
      continue;
    }
    if (r.status !== 200) throw new Error(`Đăng nhập ${name} lỗi ${r.status}: ${r.body?.error?.message}`);
    assertBot(r.body.data.user, name);
    tokenCache[name] = r.body.data.token;
    return { name, email, token: r.body.data.token };
  }
  throw new Error(`Không đăng nhập được ${name}`);
}

// ---------- Bot ----------
type Ack = { ok: boolean; data?: any; error?: { code: string; message: string } };
let stopping = false;

class Bot {
  socket!: Socket;
  chess = new Chess();
  color: 'w' | 'b' = 'w';
  ply = 0; // số nước đã đi (chess.load xóa lịch sử nên phải tự đếm)
  gameId = 0;
  pending: { ply: number; t0: number; timer: NodeJS.Timeout } | null = null;
  over = false;
  disconnecting = false; // đang cố ý ngắt (churn / dọn dẹp) nên không tính là lỗi kết nối
  churnPly = 0; // >0: ngắt kết nối khi ván đến nước này
  constructor(public acc: Account, public game: Game, public creator: boolean) {}

  connect(): Promise<void> {
    this.socket = io(URL, { auth: { token: this.acc.token }, reconnection: false, transports: ['websocket'] });
    const s = this.socket;
    s.on('game:start', (p) => this.onStart(p));
    s.on('game:move_ok', (p) => this.onMoveOk(p));
    s.on('game:move_rejected', () => {
      stat.rejected++;
      this.finishPending('rejected');
    });
    s.on('game:over', () => this.game.finish(true));
    s.on('disconnect', () => {
      if (!this.disconnecting && !this.over) stat.connErrors++;
    });
    return new Promise((resolve, reject) => {
      s.once('connect', () => resolve());
      s.once('connect_error', (e) => {
        stat.connErrors++;
        reject(new Error(`${this.acc.name}: ${e.message}`));
      });
    });
  }

  emit(event: string, payload?: unknown): Promise<Ack> {
    return new Promise((resolve) =>
      this.socket.timeout(5000).emit(event, payload, (err: Error | null, ack: Ack) => resolve(err ? { ok: false, error: { code: 'TIMEOUT', message: 'không có ack' } } : ack)),
    );
  }

  onStart(p: any) {
    this.color = p.color === 'white' ? 'w' : 'b';
    this.chess.load(p.fen);
    this.ply = p.moves?.length ?? 0;
    this.act(p.turn);
  }

  onMoveOk(p: any) {
    if (p.gameId !== this.gameId) return;
    this.chess.load(p.fen);
    this.ply = p.ply;
    if (this.pending && p.ply === this.pending.ply) this.finishPending('ok');
    if (p.isGameOver) return;
    if (this.churnPly && p.ply >= this.churnPly) return void this.churn();
    this.act(p.turn);
  }

  /** Đến lượt mình thì đi nước ngẫu nhiên; đủ MOVES nước thì bên tạo phòng xin thua. */
  act(turn: 'w' | 'b') {
    const ply = this.ply;
    if (this.over || stopping || this.pending || turn !== this.color) return;
    if (ply >= MOVES) {
      if (this.creator) void this.emit('game:resign', { gameId: this.gameId });
      return;
    }
    const moves = this.chess.moves({ verbose: true });
    if (!moves.length) return;
    const m = moves[Math.floor(Math.random() * moves.length)];
    const t0 = performance.now();
    const timer = setTimeout(() => this.finishPending('timeout'), MOVE_TIMEOUT_MS);
    this.pending = { ply: ply + 1, t0, timer };
    void this.emit('game:move', { gameId: this.gameId, from: m.from, to: m.to, ...(m.promotion && { promotion: m.promotion }) }).then((ack) => {
      if (!ack.ok && this.pending?.ply === ply + 1) {
        // game:move_rejected cũng được phát cho lỗi luật cờ; ở đây chỉ tính lỗi khác (TIMEOUT, INTERNAL_ERROR...)
        if (!['ILLEGAL_MOVE', 'NOT_YOUR_TURN'].includes(ack.error?.code ?? '')) this.finishPending('error');
      }
    });
  }

  finishPending(result: 'ok' | 'rejected' | 'error' | 'timeout') {
    const p = this.pending;
    if (!p) return;
    clearTimeout(p.timer);
    this.pending = null;
    const ms = performance.now() - p.t0;
    if (result === 'ok') {
      stat.ok++;
      latencies.push(ms);
    } else if (result !== 'rejected') stat.error++;
    samples.push({ game: this.game.index, bot: this.acc.name, ply: p.ply, ms: Math.round(ms * 100) / 100, result });
  }

  /** Giả lập rớt mạng: ngắt, chờ, kết nối lại và game:rejoin. */
  async churn() {
    this.churnPly = 0;
    this.disconnecting = true;
    this.finishPending('error');
    this.socket.disconnect();
    await sleep(1500);
    if (stopping || this.over) return;
    try {
      await this.connect();
      this.disconnecting = false;
      const t0 = performance.now();
      const ack = await this.emit('game:rejoin', { gameId: this.gameId });
      if (!ack.ok) throw new Error(ack.error?.message);
      rejoinMs.push(performance.now() - t0);
      this.chess.load(ack.data.fen);
      this.ply = ack.data.moves?.length ?? this.ply;
      if (ack.data.status === 'ACTIVE') this.act(ack.data.turn);
    } catch (e) {
      stat.rejoinFail++;
      console.log(`  rejoin thất bại (${this.acc.name}): ${(e as Error).message}`);
    }
  }

  close() {
    this.over = true;
    this.disconnecting = true;
    if (this.pending) clearTimeout(this.pending.timer);
    this.socket?.disconnect();
  }
}

class Game {
  white: Bot;
  black: Bot;
  done = false;
  completedOk = false;
  resolve!: () => void;
  finished = new Promise<void>((r) => (this.resolve = r));
  constructor(public index: number, a: Account, b: Account) {
    this.white = new Bot(a, this, true);
    this.black = new Bot(b, this, false);
    if (CHURN && index % 3 === 0) this.black.churnPly = Math.max(2, Math.floor(MOVES / 2));
  }
  finish(completed: boolean) {
    if (this.done || stopping) return; // ván bị dừng bởi Ctrl+C không tính là hoàn thành
    this.done = true;
    this.completedOk = completed;
    completed ? stat.completed++ : stat.failed++;
    this.resolve();
  }

  async run() {
    try {
      await Promise.all([this.white.connect(), this.black.connect()]);
      const c = await this.white.emit('room:create', { timeControl: TIME_CONTROL, color: 'white', rated: false });
      if (!c.ok) throw new Error(`room:create: ${c.error?.code} ${c.error?.message}`);
      this.white.gameId = this.black.gameId = c.data.gameId;
      const j = await this.black.emit('room:join', { code: c.data.code });
      if (!j.ok) throw new Error(`room:join: ${j.error?.code} ${j.error?.message}`);
      // Ván tự kết thúc khi bên tạo phòng xin thua; phòng ngừa treo thì hủy sau thời hạn
      const watchdog = setTimeout(() => this.finish(false), 60_000 + MOVES * 2000);
      await this.finished;
      clearTimeout(watchdog);
    } catch (e) {
      console.log(`  ván ${this.index} lỗi: ${(e as Error).message}`);
      this.finish(false);
    }
  }

  /** Dọn dẹp: ván còn dở thì xin thua rồi đóng socket. */
  async cleanup() {
    if (this.gameId && !this.completedOk) await this.white.emit('game:resign', { gameId: this.gameId }).catch(() => undefined);
    this.white.close();
    this.black.close();
  }
  get gameId() {
    return this.white.gameId;
  }
}

// ---------- Báo cáo ----------
function report(runSec: number, games: number) {
  const sorted = [...latencies].sort((a, b) => a - b);
  const avg = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
  const r = (n: number) => Math.round(n * 100) / 100;
  const rj = [...rejoinMs].sort((a, b) => a - b);
  const summary = {
    config: { url: URL, games, moves: MOVES, timeControl: TIME_CONTROL, ramp: RAMP_MS, churn: CHURN },
    latencyMs: { avg: r(avg), p50: r(pct(sorted, 50)), p95: r(pct(sorted, 95)), p99: r(pct(sorted, 99)), max: r(sorted[sorted.length - 1] ?? 0) },
    moves: { ok: stat.ok, rejected: stat.rejected, error: stat.error },
    games: { completed: stat.completed, failed: stat.failed },
    rejoin: { count: rejoinMs.length, failed: stat.rejoinFail, avgMs: r(rj.length ? rj.reduce((a, b) => a + b, 0) / rj.length : 0) },
    connectionErrors: stat.connErrors,
    runSeconds: r(runSec),
  };
  console.log('\n===== KẾT QUẢ LOAD TEST =====');
  console.log(`Máy chủ: ${URL} | ván: ${games} | nước/ván: ${MOVES} | bộ thời gian: ${TIME_CONTROL} | ramp: ${RAMP_MS || 'không'} | churn: ${CHURN ? 'có' : 'không'}`);
  console.log(`Độ trễ nước đi (ms): avg ${summary.latencyMs.avg} | p50 ${summary.latencyMs.p50} | p95 ${summary.latencyMs.p95} | p99 ${summary.latencyMs.p99} | max ${summary.latencyMs.max}`);
  console.log(`Nước đi: ok ${stat.ok} | bị từ chối ${stat.rejected} | lỗi/timeout ${stat.error}`);
  console.log(`Ván hoàn thành: ${stat.completed}/${games} (lỗi ${stat.failed})`);
  if (CHURN) console.log(`Rejoin: ${rejoinMs.length} lần, thất bại ${stat.rejoinFail}, trung bình ${summary.rejoin.avgMs} ms`);
  console.log(`Lỗi kết nối: ${stat.connErrors} | thời gian chạy: ${summary.runSeconds}s`);

  fs.mkdirSync(RESULT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = path.join(RESULT_DIR, `loadtest_${games}games_${stamp}`);
  fs.writeFileSync(`${base}.json`, JSON.stringify(summary, null, 2));
  fs.writeFileSync(`${base}.csv`, ['game,bot,ply,latency_ms,result', ...samples.map((s) => `${s.game},${s.bot},${s.ply},${s.ms},${s.result}`)].join('\n'));
  console.log(`Đã xuất: ${path.relative(process.cwd(), base)}.json và .csv`);
}

// ---------- Chạy ----------
async function main() {
  console.log(`Load test: ${GAMES} ván đồng thời, ${MOVES} nước/ván, ${TIME_CONTROL}, ${URL}`);
  console.log('Chuẩn bị tài khoản loadbot_1..' + GAMES * 2);
  const accounts: Account[] = [];
  for (let n = 1; n <= GAMES * 2; n++) accounts.push(await getAccount(n)); // tuần tự để không dồn ép máy chủ
  fs.mkdirSync(RESULT_DIR, { recursive: true });
  fs.writeFileSync(tokenFile, JSON.stringify(tokenCache));

  const games = Array.from({ length: GAMES }, (_, i) => new Game(i + 1, accounts[i * 2], accounts[i * 2 + 1]));
  let cleaned = false;
  const shutdown = async (code: number) => {
    if (cleaned) return;
    cleaned = true;
    stopping = true;
    console.log('\nĐang dọn dẹp: kết thúc các ván còn dở và đóng kết nối...');
    await Promise.all(games.map((g) => g.cleanup()));
    await sleep(300);
    report((performance.now() - started) / 1000, GAMES);
    process.exit(code);
  };
  process.on('SIGINT', () => void shutdown(130));
  process.on('SIGTERM', () => void shutdown(143));

  const started = performance.now();
  console.log('Bắt đầu chơi...');
  await Promise.all(
    games.map(async (g, i) => {
      if (RAMP_MS) await sleep(i * RAMP_MS);
      if (!stopping) await g.run();
    }),
  );
  await shutdown(stat.failed || stat.connErrors ? 1 : 0);
}

main().catch((e) => {
  console.error('Lỗi:', e.message);
  process.exit(1);
});
