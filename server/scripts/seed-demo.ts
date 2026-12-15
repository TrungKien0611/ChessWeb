/**
 * Nạp dữ liệu demo: tài khoản demo, ~14 ván đã kết thúc (nước đi thật chạy qua chess.js), lịch sử Elo tính bằng hàm Elo của dự án,
 * 2 bản phân tích có sẵn (không cần mạng/Gemini), nhật ký quản trị mẫu và số liệu cho biểu đồ admin 14 ngày.
 *
 *   npm run seed:demo             nạp dữ liệu (đã có thì bỏ qua, chạy lại không nhân đôi)
 *   npm run seed:demo -- --reset  xóa dữ liệu demo rồi nạp lại
 *
 * Nhận diện dữ liệu demo: ván có room_code DEMO01..DEMO15, tài khoản trong danh sách DEMO_USERS, nhật ký có detail.demo = true.
 * Không bao giờ xóa admin/player1-3 và không đụng schema. Cần đã chạy database/seed.sql (4 tài khoản có sẵn).
 */
import '../src/config/env'; // nạp .env
import bcrypt from 'bcryptjs';
import { Chess } from 'chess.js';
import type { Prisma } from '@prisma/client';
import { analyzeMoves } from '../src/analysis/analyzer';
import type { Evaluator } from '../src/analysis/analyzer';
import { computeElo } from '../src/game/elo';
import { ENGINE_LEVELS, engineName } from '../src/game/engineLevels';
import type { EngineLevel } from '../src/game/engineLevels';
import { prisma } from '../src/utils/prisma';

const PASSWORD = 'Rook@2026';
const BASE_USERS = ['player1', 'player2', 'player3']; // tài khoản có sẵn từ seed.sql: không bao giờ bị xóa
const DAY = 86_400_000;
const CODE_RE = /^DEMO\d{2}$/;

/** Tài khoản demo. elo: Elo khởi điểm (chỉ người chơi ván xếp hạng mới lên bảng xếp hạng); daysAgo: ngày đăng ký. */
const DEMO_USERS = [
  { username: 'minh', elo: 1420, daysAgo: 13 },
  { username: 'lan', elo: 1340, daysAgo: 13 },
  { username: 'huy', elo: 1265, daysAgo: 12 },
  { username: 'binh', elo: 1200, daysAgo: 11 },
  { username: 'khoa', elo: 1180, daysAgo: 10 },
  { username: 'thao', elo: 1235, daysAgo: 10 },
  { username: 'cuong', elo: 1200, daysAgo: 8, locked: true },
  { username: 'dat', elo: 1200, daysAgo: 7 },
  { username: 'giang', elo: 1200, daysAgo: 5 },
  { username: 'nam', elo: 1200, daysAgo: 4 },
  { username: 'linh', elo: 1200, daysAgo: 3 },
  { username: 'duc', elo: 1200, daysAgo: 2 },
];

// Ván cờ ngắn, hợp lệ (đã kiểm tra bằng chess.js). Kết quả khai báo ở dưới được kiểm lại khi chạy.
const PGN = {
  scholar: 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#',
  fool: 'f3 e5 g4 Qh4#',
  legal: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#',
  giuoco: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5',
  queensGambit: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7',
  sicilian: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
  stalemate: 'e3 a5 Qh5 Ra6 Qxa5 h5 Qxc7 Rah6 h4 f6 Qxd7+ Kf7 Qxb7 Qd3 Qxb8 Qh7 Qxc8 Kg6 Qe6', // Sam Loyd: hết nước đi
  knights: 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8', // lặp thế 3 lần
  ruy: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3',
  french: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3',
  caro: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4',
  english: 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6',
  petrov: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 c4 Nb4 Be2 O-O Nc3 Bf5',
  queenPawn: 'd4 Nf6 c4 e6 Nc3 Bb4',
};

type End = 'checkmate' | 'timeout' | 'resign' | 'stalemate' | 'insufficient_material' | 'threefold' | 'fifty_move' | 'agreement' | 'abandoned';
type Res = '1-0' | '0-1' | '1/2-1/2';
type Tc = '3+2' | '5+0' | '10+0';
interface DemoGame {
  white: string | null; // null = máy
  black: string | null;
  tc: Tc;
  rated: boolean;
  level?: EngineLevel;
  pgn: keyof typeof PGN;
  result: Res;
  reason: End;
  daysAgo: number;
  hour: number; // giờ Việt Nam
  leftMs?: number; // ván hết giờ: thời gian còn lại của bên thua ngay trước khi rớt cờ
  analysis?: boolean;
}

// Thứ tự trong mảng cũng là thứ tự thời gian (Elo được tính lần lượt theo thứ tự này).
const GAMES: DemoGame[] = [
  { white: 'minh', black: 'lan', tc: '5+0', rated: true, pgn: 'scholar', result: '1-0', reason: 'checkmate', daysAgo: 13, hour: 20 },
  { white: 'player1', black: 'huy', tc: '3+2', rated: true, pgn: 'giuoco', result: '0-1', reason: 'resign', daysAgo: 12, hour: 9, analysis: true },
  { white: 'lan', black: 'player2', tc: '10+0', rated: true, pgn: 'queensGambit', result: '0-1', reason: 'timeout', daysAgo: 12, hour: 21, leftMs: 22_000 },
  { white: 'huy', black: 'minh', tc: '5+0', rated: true, pgn: 'fool', result: '0-1', reason: 'checkmate', daysAgo: 10, hour: 19 },
  { white: 'player2', black: 'player3', tc: '5+0', rated: true, pgn: 'sicilian', result: '1/2-1/2', reason: 'agreement', daysAgo: 9, hour: 10 },
  { white: 'khoa', black: 'thao', tc: '3+2', rated: true, pgn: 'legal', result: '1-0', reason: 'checkmate', daysAgo: 9, hour: 20 },
  { white: 'player3', black: 'player1', tc: '10+0', rated: true, pgn: 'stalemate', result: '1/2-1/2', reason: 'stalemate', daysAgo: 7, hour: 15 },
  { white: 'player1', black: 'minh', tc: '5+0', rated: true, pgn: 'ruy', result: '1-0', reason: 'abandoned', daysAgo: 6, hour: 21 },
  { white: 'thao', black: 'lan', tc: '3+2', rated: false, pgn: 'french', result: '0-1', reason: 'resign', daysAgo: 6, hour: 11 },
  { white: 'player2', black: 'khoa', tc: '5+0', rated: true, pgn: 'caro', result: '1-0', reason: 'timeout', daysAgo: 4, hour: 20, leftMs: 17_000 },
  { white: 'lan', black: 'huy', tc: '3+2', rated: true, pgn: 'knights', result: '1/2-1/2', reason: 'threefold', daysAgo: 3, hour: 14 },
  { white: 'player1', black: 'player2', tc: '5+0', rated: true, pgn: 'english', result: '1-0', reason: 'resign', daysAgo: 2, hour: 21, analysis: true },
  { white: 'player1', black: null, tc: '5+0', rated: false, level: 'easy', pgn: 'scholar', result: '1-0', reason: 'checkmate', daysAgo: 1, hour: 9 },
  { white: null, black: 'player2', tc: '10+0', rated: false, level: 'hard', pgn: 'petrov', result: '1-0', reason: 'resign', daysAgo: 0, hour: -1 }, // hour -1: cách đây 3 giờ
];
const ABORTED = { white: 'huy', black: 'khoa', pgn: 'queenPawn', daysAgo: 1, hour: 22 } as const; // ván bị admin hủy

// ---- Phân tích mẫu: điểm (centipawn, góc nhìn Trắng) sau mỗi nước và nước tốt hơn khai báo bằng SAN. Nước không khai báo = trùng nước tốt nhất. ----
const ANALYSES: Record<number, { evals: number[]; better: Record<number, string>; ai: { summary: string; keyMoments: { ply: number; explanation: string; suggestion: string }[]; tips: string[] } }> = {
  1: {
    evals: [20, 25, 18, 28, 22, 35, 28, 40, 32, 55, 48, 60, 55, -30, -25, -60, -20],
    better: { 13: 'Nc3', 15: 'Qxd2', 16: 'Nxe4' },
    ai: {
      summary: 'Hai bên chơi khai cuộc Giuoco Piano đúng lý thuyết đến nước 12. Sai lầm lớn nhất của Trắng là 13.Bd2, cho Đen đổi tượng có lợi và giành quyền chủ động ở trung tâm; Trắng còn thiếu chính xác ở nước 15 khi bắt lại bằng Mã.',
      keyMoments: [
        { ply: 13, explanation: 'Bd2 cho phép Đen đổi tượng đen rồi chiếm thế chủ động ở trung tâm.', suggestion: 'Nc3 chặn chiếu và giữ cấu trúc tốt chắc chắn hơn.' },
        { ply: 15, explanation: 'Bắt lại bằng Mã b1 làm Hậu chậm tham gia trận đấu.', suggestion: 'Qxd2 giúp phát triển Hậu sớm và giữ thế cân bằng.' },
      ],
      tips: ['Trong khai cuộc, trước khi chắn chiếu hãy so sánh các nước chắn khác nhau.', 'Ưu tiên bắt quân bằng quân giúp phát triển thêm một quân khác.', 'Sau mỗi lần đổi quân, kiểm tra lại quân nào của bạn còn chưa ra trận.'],
    },
  },
  11: {
    evals: [18, 22, 14, 26, 20, 28, 22, -30, -10, 25, 40, 60, 210],
    better: { 7: 'd4', 8: 'Be7', 12: 'Nxc3' },
    ai: {
      summary: 'Ván mở đầu theo thế Anh (1.c4), Trắng giữ thế chủ động nhờ phát triển nhanh và kiểm soát trung tâm. Bước ngoặt là nước 12...Nb6, khiến Đen để Trắng chiếm ưu thế rõ rệt.',
      keyMoments: [
        { ply: 12, explanation: 'Mã lùi về b6 bỏ lỡ cơ hội đổi quân để giải tỏa áp lực lên trung tâm.', suggestion: 'Nxc3 rồi bxc3 giúp Đen giảm bớt sức ép.' },
        { ply: 7, explanation: 'g3 làm chậm kế hoạch kiểm soát trung tâm, cho Đen thời gian đẩy tốt d5.', suggestion: 'd4 mở trung tâm sớm hơn và giữ thế chủ động.' },
      ],
      tips: ['Ưu tiên kiểm soát trung tâm trong 10 nước đầu.', 'Trước khi lùi quân, hãy xem có nước đổi quân nào giảm áp lực không.', 'Khi đối thủ mở thế, hãy tìm quân yếu nhất của họ để tấn công.'],
    },
  },
};

// ---- Tiện ích ----
const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Thời điểm `hour` giờ (giờ Việt Nam) của ngày cách đây `daysAgo` ngày. */
const vnTime = (daysAgo: number, hour: number): Date => {
  if (hour < 0) return new Date(Date.now() - 3 * 3600_000);
  const vn = new Date(Date.now() + 7 * 3600_000);
  const midnight = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - 7 * 3600_000;
  return new Date(midnight - daysAgo * DAY + hour * 3600_000);
};

const parseTc = (tc: Tc) => {
  const [m, s] = tc.split('+').map(Number);
  return { base: Math.round(m * 60_000), inc: Math.round(s * 1000) };
};

interface BuiltMove { ply: number; san: string; uci: string; fen: string; spent: number; clockAfter: number; at: number }

/** Chạy các nước qua chess.js, sinh fen/san/uci và thời gian suy nghĩ (giả lập có hạt giống cố định nên chạy lại ra y hệt). */
function build(g: DemoGame, index: number) {
  const chess = new Chess();
  const sans = PGN[g.pgn].split(' ');
  const { base, inc } = parseTc(g.tc);
  const rand = mulberry32(index * 7919 + 13);
  const loserColor = g.reason === 'timeout' ? (g.result === '1-0' ? 'b' : 'w') : null;
  const loserCount = sans.filter((_, i) => (i % 2 === 0 ? 'w' : 'b') === loserColor).length;
  let loserSpent: number[] = [];
  if (loserColor) {
    const total = base + inc * loserCount - (g.leftMs ?? 15_000);
    const w = Array.from({ length: loserCount }, () => 0.6 + 0.8 * rand());
    const sum = w.reduce((a, b) => a + b, 0);
    loserSpent = w.map((x) => Math.round((total * x) / sum));
    loserSpent[loserCount - 1] += total - loserSpent.reduce((a, b) => a + b, 0);
  }
  const clock = { w: base, b: base };
  let elapsed = 0;
  let loserIdx = 0;
  const moves: BuiltMove[] = [];
  sans.forEach((san, i) => {
    const color = i % 2 === 0 ? 'w' : 'b';
    const m = chess.move(san);
    const spent = color === loserColor ? loserSpent[loserIdx++] : Math.round(1200 + rand() * Math.min(clock[color] * 0.07, 22_000));
    clock[color] = clock[color] - spent + inc;
    elapsed += spent;
    moves.push({ ply: i + 1, san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fen: chess.fen(), spent, clockAfter: clock[color], at: elapsed });
  });

  // Kiểm tra kết quả khai báo đúng với bàn cờ
  const lastMover = sans.length % 2 === 1 ? '1-0' : '0-1';
  const ok =
    g.reason === 'checkmate' ? chess.isCheckmate() && g.result === lastMover
    : g.reason === 'stalemate' ? chess.isStalemate() && g.result === '1/2-1/2'
    : g.reason === 'threefold' ? chess.isThreefoldRepetition() && g.result === '1/2-1/2'
    : g.reason === 'agreement' ? g.result === '1/2-1/2' && !chess.isGameOver()
    : !chess.isGameOver() && g.result !== '1/2-1/2'; // resign, timeout, abandoned
  if (!ok) throw new Error(`Ván demo ${index + 1} (${g.pgn}): kết quả khai báo ${g.result}/${g.reason} không khớp bàn cờ`);

  const tail = g.reason === 'timeout' ? (g.leftMs ?? 15_000) : g.reason === 'resign' ? 9_000 : g.reason === 'agreement' ? 12_000 : g.reason === 'abandoned' ? 60_000 : 0;
  const endAfter = elapsed + tail;
  const white = loserColor === 'w' ? 0 : clock.w;
  const black = loserColor === 'b' ? 0 : clock.b;
  return { chess, moves, base, inc, endAfter, white, black };
}

const pgnOf = (chess: Chess, g: DemoGame, startedAt: Date) => {
  const name = (u: string | null) => u ?? engineName(g.level!);
  const { base, inc } = parseTc(g.tc);
  const headers: Record<string, string> = {
    Event: 'Chess Online',
    Date: startedAt.toISOString().slice(0, 10).replace(/-/g, '.'),
    White: name(g.white),
    Black: name(g.black),
    Result: g.result,
    TimeControl: `${base / 1000}+${inc / 1000}`,
    Termination: g.reason,
  };
  for (const [k, v] of Object.entries(headers)) chess.setHeader(k, v);
  return chess.pgn();
};

type Tx = Prisma.TransactionClient;

/** Tính lại Elo và thắng/hòa/thua từ dữ liệu còn lại (rating_history và ván xếp hạng đã kết thúc) cho các tài khoản có sẵn. */
async function recomputeStats(tx: Tx, usernames: string[]) {
  const users = await tx.users.findMany({ where: { username: { in: usernames } }, select: { id: true } });
  for (const { id } of users) {
    const last = await tx.rating_history.findFirst({ where: { user_id: id }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }] });
    const rated = { is_rated: true, status: 'FINISHED' as const };
    const [wins, losses, draws] = await Promise.all([
      tx.games.count({ where: { ...rated, OR: [{ white_id: id, result: 'WHITE_WIN' }, { black_id: id, result: 'BLACK_WIN' }] } }),
      tx.games.count({ where: { ...rated, OR: [{ white_id: id, result: 'BLACK_WIN' }, { black_id: id, result: 'WHITE_WIN' }] } }),
      tx.games.count({ where: { ...rated, result: 'DRAW', OR: [{ white_id: id }, { black_id: id }] } }),
    ]);
    await tx.users.update({ where: { id }, data: { elo: last?.elo_after ?? 1200, wins, draws, losses } });
  }
}

/** Xóa dữ liệu demo. Không đụng admin/player1-3 (chỉ tính lại Elo của họ cho khớp phần dữ liệu thật còn lại). */
async function reset(tx: Tx) {
  const games = await tx.games.findMany({ where: { room_code: { startsWith: 'DEMO' } }, select: { id: true, room_code: true } });
  const ids = games.filter((g) => CODE_RE.test(g.room_code ?? '')).map((g) => g.id);
  await tx.ai_usage_logs.deleteMany({ where: { game_id: { in: ids } } });
  await tx.user_reports.deleteMany({ where: { game_id: { in: ids } } });
  await tx.games.deleteMany({ where: { id: { in: ids } } }); // moves, analyses, chat_messages, rating_history xóa theo (CASCADE)
  await tx.audit_logs.deleteMany({ where: { detail: { path: ['demo'], equals: true } } });

  let kept = 0;
  for (const d of DEMO_USERS) {
    const u = await tx.users.findFirst({ where: { username: d.username }, select: { id: true, role: true } });
    if (!u || u.role !== 'PLAYER') continue;
    const used = (await tx.games.count({ where: { OR: [{ white_id: u.id }, { black_id: u.id }] } })) + (await tx.chat_messages.count({ where: { sender_id: u.id } }));
    if (used > 0) {
      kept++; // tài khoản demo đã được dùng chơi thật: giữ lại để không mất ván
      continue;
    }
    await tx.audit_logs.deleteMany({ where: { user_id: u.id } });
    await tx.ai_usage_logs.deleteMany({ where: { user_id: u.id } });
    await tx.user_reports.deleteMany({ where: { OR: [{ reporter_id: u.id }, { reported_id: u.id }] } });
    await tx.rating_history.deleteMany({ where: { user_id: u.id } });
    await tx.users.delete({ where: { id: u.id } }); // friendships xóa theo (CASCADE)
  }
  await recomputeStats(tx, BASE_USERS);
  console.log(`Đã xóa dữ liệu demo: ${ids.length} ván${kept ? `, giữ lại ${kept} tài khoản demo đã có ván thật` : ''}.`);
}

async function load(tx: Tx) {
  const base = await tx.users.findMany({ where: { username: { in: ['admin', ...BASE_USERS] } } });
  if (base.length < 4) throw new Error('Thiếu tài khoản admin/player1-3. Hãy chạy database/seed.sql trước.');
  const admin = base.find((u) => u.username === 'admin')!;

  // Tài khoản demo (đã có thì giữ nguyên mật khẩu)
  const hash = bcrypt.hashSync(PASSWORD, 10);
  for (const d of DEMO_USERS) {
    const exists = await tx.users.findFirst({ where: { username: { equals: d.username, mode: 'insensitive' } } });
    if (exists) continue;
    await tx.users.create({
      data: { username: d.username, email: `${d.username}@chess.local`, password_hash: hash, status: d.locked ? 'LOCKED' : 'ACTIVE', created_at: vnTime(d.daysAgo, 8) },
    });
  }
  const users = await tx.users.findMany({ where: { username: { in: [...BASE_USERS, ...DEMO_USERS.map((d) => d.username)] } } });
  const idOf = (name: string | null) => (name ? users.find((u) => u.username === name)!.id : null);

  await recomputeStats(tx, BASE_USERS);
  const elo = new Map<string, number>();
  for (const d of DEMO_USERS) elo.set(d.username, d.elo);
  for (const name of BASE_USERS) elo.set(name, (await tx.users.findFirstOrThrow({ where: { username: name } })).elo);
  const tally = new Map<string, { wins: number; draws: number; losses: number }>();
  const mark = (name: string) => tally.get(name) ?? tally.set(name, { wins: 0, draws: 0, losses: 0 }).get(name)!;

  const analysisTargets: { gameId: number; key: number; moves: BuiltMove[] }[] = [];
  for (const [i, g] of GAMES.entries()) {
    const b = build(g, i);
    const startedAt = vnTime(g.daysAgo, g.hour);
    if (g.hour >= 0) startedAt.setMinutes(((i * 17) % 50) + 3);
    const t = (ms: number) => new Date(startedAt.getTime() + ms);
    const endedAt = t(b.endAfter);
    const row = await tx.games.create({
      data: {
        mode: g.level ? 'PVE' : 'PVP',
        white_id: idOf(g.white),
        black_id: idOf(g.black),
        engine_level: g.level ? ENGINE_LEVELS[g.level].db : null,
        base_time_ms: b.base,
        increment_ms: b.inc,
        is_rated: g.rated,
        status: 'FINISHED',
        room_code: `DEMO${String(i + 1).padStart(2, '0')}`,
        result: g.result === '1-0' ? 'WHITE_WIN' : g.result === '0-1' ? 'BLACK_WIN' : 'DRAW',
        end_reason: g.reason,
        fen: b.chess.fen(),
        pgn: pgnOf(b.chess, g, startedAt),
        white_time_ms: b.white,
        black_time_ms: b.black,
        turn_started_at: null,
        created_at: t(-25_000),
        started_at: startedAt,
        ended_at: endedAt,
        updated_at: endedAt,
        moves: { create: b.moves.map((m) => ({ ply: m.ply, san: m.san, uci: m.uci, fen_after: m.fen, time_spent_ms: m.spent, clock_after_ms: m.clockAfter, created_at: t(m.at) })) },
      },
      select: { id: true },
    });

    // Elo: đúng hàm của dự án, tính lần lượt theo thứ tự thời gian (chỉ ván PvP xếp hạng)
    if (g.rated && g.white && g.black) {
      const score = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5;
      const r = computeElo(elo.get(g.white)!, elo.get(g.black)!, score);
      elo.set(g.white, r.white.after);
      elo.set(g.black, r.black.after);
      await tx.rating_history.createMany({
        data: [
          { user_id: idOf(g.white)!, game_id: row.id, elo_before: r.white.before, elo_after: r.white.after, created_at: endedAt },
          { user_id: idOf(g.black)!, game_id: row.id, elo_before: r.black.before, elo_after: r.black.after, created_at: endedAt },
        ],
      });
      const [w, bl] = [mark(g.white), mark(g.black)];
      if (score === 1) (w.wins++, bl.losses++);
      else if (score === 0) (w.losses++, bl.wins++);
      else (w.draws++, bl.draws++);
    }
    if (g.analysis) analysisTargets.push({ gameId: row.id, key: i, moves: b.moves });
  }

  // Tài khoản demo: đặt thẳng Elo và thắng/hòa/thua từ mô phỏng. player1-3: tính lại từ rating_history (Elo = dòng lịch sử mới nhất)
  for (const [name, s] of tally) if (!BASE_USERS.includes(name)) await tx.users.update({ where: { id: idOf(name)! }, data: { elo: elo.get(name)!, wins: s.wins, draws: s.draws, losses: s.losses } });
  await recomputeStats(tx, BASE_USERS);

  // Ván bị admin hủy + nhật ký quản trị mẫu
  {
    const c = new Chess();
    const ms = PGN[ABORTED.pgn].split(' ').map((san, i) => {
      const m = c.move(san);
      return { ply: i + 1, san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fen: c.fen() };
    });
    const startedAt = vnTime(ABORTED.daysAgo, ABORTED.hour);
    const base = 300_000;
    const aborted = await tx.games.create({
      data: {
        mode: 'PVP', white_id: idOf(ABORTED.white), black_id: idOf(ABORTED.black), base_time_ms: base, increment_ms: 0, is_rated: false, status: 'ABORTED', room_code: 'DEMO15',
        fen: c.fen(), white_time_ms: base - 41_000, black_time_ms: base - 36_000, created_at: new Date(startedAt.getTime() - 20_000), started_at: startedAt,
        ended_at: new Date(startedAt.getTime() + 5 * 60_000), updated_at: new Date(startedAt.getTime() + 5 * 60_000),
        moves: { create: ms.map((m, i) => ({ ply: m.ply, san: m.san, uci: m.uci, fen_after: m.fen, time_spent_ms: 6000 + i * 700, clock_after_ms: base - (i + 1) * 6500, created_at: new Date(startedAt.getTime() + (i + 1) * 7000) })) },
      },
      select: { id: true },
    });
    const log = (daysAgo: number, hour: number, action: string, target: { type: 'user' | 'game'; id: number; name?: string }, reason?: string) =>
      tx.audit_logs.create({
        data: { user_id: admin.id, action, created_at: vnTime(daysAgo, hour), detail: { targetType: target.type, targetId: target.id, targetName: target.name ?? null, reason: reason ?? null, ip: '127.0.0.1', demo: true } },
      });
    await log(9, 16, 'user.reset_password', { type: 'user', id: idOf('huy')!, name: 'huy' });
    await log(8, 10, 'user.lock', { type: 'user', id: idOf('cuong')!, name: 'cuong' }, 'Nghi ngờ dùng phần mềm hỗ trợ khi chơi');
    await log(6, 20, 'user.lock', { type: 'user', id: idOf('duc')!, name: 'duc' }, 'Spam chat trong ván');
    await log(5, 9, 'user.unlock', { type: 'user', id: idOf('duc')!, name: 'duc' }, 'Đã nhắc nhở, mở khóa lại');
    await log(1, 22, 'game.cancel', { type: 'game', id: aborted.id }, 'Ván treo: một bên mất kết nối');
  }

  // Phân tích mẫu: chạy analyzeMoves của dự án với điểm khai báo sẵn nên số liệu (nhãn, mất điểm, độ chính xác) đúng cách tính thật
  for (const t of analysisTargets) {
    const spec = ANALYSES[t.key];
    if (!spec) throw new Error(`Chưa có dữ liệu phân tích mẫu cho ván demo ${t.key + 1}`);
    const fens = ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ...t.moves.map((m) => m.fen)];
    const evaluate: Evaluator = async (fen) => {
      const i = fens.indexOf(fen);
      const next = t.moves[i]; // nước sắp đi từ thế này
      let best = next?.uci ?? null;
      const alt = next && spec.better[next.ply];
      if (alt) {
        const m = new Chess(fen).move(alt); // SAN không hợp lệ thì ném lỗi ngay
        best = m.from + m.to + (m.promotion ?? '');
      }
      return { bestmove: best, scoreCp: spec.evals[i] };
    };
    if (spec.evals.length !== t.moves.length + 1) throw new Error(`Phân tích mẫu ván ${t.key + 1}: cần ${t.moves.length + 1} giá trị điểm`);
    const result = await analyzeMoves(t.moves.map((m) => ({ ply: m.ply, san: m.san, uci: m.uci, fen: m.fen })), evaluate, 12);
    await tx.analyses.create({
      data: {
        game_id: t.gameId, status: 'DONE', engine_depth: 12, white_accuracy: result.white.accuracy, black_accuracy: result.black.accuracy,
        moves_eval: result as unknown as Prisma.InputJsonValue, ai_feedback: { status: 'DONE', model: 'nhận xét mẫu', ...spec.ai },
      },
    });
  }
}

async function main() {
  const doReset = process.argv.includes('--reset');
  await prisma.$transaction(
    async (tx) => {
      if (doReset) await reset(tx);
      const existing = await tx.games.count({ where: { room_code: { startsWith: 'DEMO' } } });
      if (existing > 0) {
        console.log(`Dữ liệu demo đã có (${existing} ván), bỏ qua. Dùng "npm run seed:demo -- --reset" để nạp lại từ đầu.`);
        return;
      }
      await load(tx);
      console.log(`Đã nạp dữ liệu demo: ${DEMO_USERS.length} tài khoản, ${GAMES.length} ván kết thúc, 1 ván bị hủy, 2 bản phân tích, 5 nhật ký quản trị.`);
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  const top = await prisma.users.findMany({ where: { role: 'PLAYER', status: 'ACTIVE' }, orderBy: [{ elo: 'desc' }, { id: 'asc' }] });
  console.log('\nBảng xếp hạng sau khi nạp (Elo | thắng/hòa/thua):');
  for (const [i, u] of top.filter((u) => u.wins + u.draws + u.losses > 0).slice(0, 10).entries()) console.log(`  ${i + 1}. ${u.username.padEnd(8)} ${u.elo} | ${u.wins}/${u.draws}/${u.losses}`);
  console.log(`\nTài khoản demo: admin@chess.local, player1-3@chess.local, <tên>@chess.local (minh, lan, huy...) — mật khẩu ${PASSWORD}`);
}

main()
  .catch((e) => {
    console.error('Lỗi seed demo:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
