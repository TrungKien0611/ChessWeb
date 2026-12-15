// Kiểm thử phân tích ván (không gọi Gemini thật, không cần chạy server riêng).
// Chạy cả ứng dụng ngay trong tiến trình này với engine giả (cờ theo vật chất, 2 nước) và AI giả.
// Nếu STOCKFISH_PATH dùng được thì chạy thêm phần "Stockfish thật" ở cuối; không thì in SKIP.
// Cần CSDL (DATABASE_URL trong .env). Chạy: npm run test:analysis
import '../src/config/env';
import { Chess } from 'chess.js';
import http from 'http';
import type { AddressInfo } from 'net';
import app from '../src/app';
import { analyzeMoves } from '../src/analysis/analyzer';
import type { Evaluator } from '../src/analysis/analyzer';
import { deps } from '../src/analysis/deps';
import { autoAnalyze, resumeAnalyses } from '../src/analysis/queue';
import type { AIProvider } from '../src/ai/AIProvider';
import { stockfish } from '../src/engine/stockfish';
import { prisma } from '../src/utils/prisma';

let total = 0;
let failed = 0;
const check = (ok: boolean, label: string, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  -> ${detail}` : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- Engine giả: vật chất + tìm 2 nước (đi rồi đối thủ đáp lại) ----
const VALUE: Record<string, number> = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };
const material = (c: Chess) => c.board().flat().reduce((s, p) => (p ? s + (p.color === 'w' ? VALUE[p.type] : -VALUE[p.type]) : s), 0);
const search = (c: Chess, depth: number): { score: number; best?: string } => {
  const sign = c.turn() === 'w' ? 1 : -1;
  if (c.isCheckmate()) return { score: -100_000 };
  if (c.isDraw() || depth === 0) return { score: sign * material(c) };
  let best = -Infinity;
  let bestMove: string | undefined;
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    const v = -search(c, depth - 1).score;
    c.undo();
    if (v > best) (best = v), (bestMove = m.from + m.to + (m.promotion ?? ''));
  }
  return { score: best, best: bestMove };
};
let evalCalls = 0;
const fakeEvaluate: Evaluator = async (fen) => {
  evalCalls++;
  const c = new Chess(fen);
  if (c.isCheckmate()) return { bestmove: null, mate: 0, winner: c.turn() === 'w' ? 'black' : 'white' };
  const { score, best } = search(c, 2);
  return { bestmove: best ?? null, scoreCp: c.turn() === 'w' ? score : -score };
};

// ---- AI giả ----
const prompts: string[] = [];
let aiMode: 'good' | 'badThenGood' | 'alwaysBad' = 'good';
let aiCalls = 0;
const GOOD = (ply: number) => JSON.stringify({ summary: 'Trắng mất hậu rất sớm. Đen chỉ cần giữ vững.', keyMoments: [{ ply, explanation: 'Hậu bị ăn.', suggestion: 'Nên phát triển quân.' }, { ply: 99, explanation: 'Nước bịa', suggestion: '' }], tips: ['a', 'b', 'c', 'd'] });
const fakeProvider: AIProvider = {
  model: 'fake-model',
  async generate(prompt) {
    aiCalls++;
    prompts.push(prompt);
    const ply = Number(/"worstMoves":\[\{"ply":(\d+)/.exec(prompt)?.[1] ?? 0);
    if (aiMode === 'alwaysBad' || (aiMode === 'badThenGood' && aiCalls % 2 === 1)) return { text: '{ không phải json' };
    return { text: GOOD(ply), tokens: 123 };
  },
};

// ---- HTTP ----
let base = '';
type Res = { status: number; body: any };
const call = async (method: string, path: string, token?: string, body?: unknown): Promise<Res> => {
  const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const stamp = Date.now() % 1_000_000;
const userIds: number[] = [];
type U = { id: number; name: string; token: string };
async function newUser(tag: string): Promise<U> {
  const name = `an_${tag}_${stamp}`;
  const r = await call('POST', '/api/auth/register', undefined, { username: name, email: `${name}@chess.local`, password: 'Rook@2026' });
  if (r.status !== 201) throw new Error(`Đăng ký thất bại: ${JSON.stringify(r.body)}`);
  userIds.push(r.body.data.user.id);
  return { id: r.body.data.user.id, name, token: r.body.data.token };
}
const waitFor = async (token: string, gid: number, until: (d: any) => boolean, ms = 15_000): Promise<any> => {
  const end = Date.now() + ms;
  for (;;) {
    const r = await call('GET', `/api/games/${gid}/analysis`, token);
    if (until(r.body.data) || Date.now() > end) return r.body.data;
    await sleep(80);
  }
};
const done = (d: any) => d.status === 'DONE' || d.status === 'FAILED';

/** Tạo ván đã kết thúc từ danh sách SAN. */
async function newGame(white: U, black: U, sans: string[], status: 'FINISHED' | 'ACTIVE' = 'FINISHED', mode: 'PVP' | 'PVE' = 'PVP') {
  const g = await prisma.games.create({
    data: {
      mode,
      white_id: white.id,
      black_id: mode === 'PVE' ? null : black.id,
      engine_level: mode === 'PVE' ? 'EASY' : null,
      base_time_ms: 180_000,
      increment_ms: 2000,
      white_time_ms: 100_000,
      black_time_ms: 100_000,
      status,
      ...(status === 'FINISHED' && { result: 'BLACK_WIN', end_reason: 'resign', ended_at: new Date() }),
    },
  });
  const c = new Chess();
  for (let i = 0; i < sans.length; i++) {
    const m = c.move(sans[i]);
    await prisma.moves.create({ data: { game_id: g.id, ply: i + 1, san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fen_after: c.fen(), time_spent_ms: 1000, clock_after_ms: 90_000 } });
  }
  return g.id;
}

const BLUNDER = ['e4', 'd5', 'Qg4', 'Bxg4']; // ply 3: hậu Trắng đi vào ô bị ăn
const CLEAN = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'];

async function main() {
  const server = http.createServer(app).listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  deps.evaluate = fakeEvaluate;
  deps.provider = null;
  deps.dailyLimit = 3;

  const w = await newUser('w');
  const b = await newUser('b');
  const x = await newUser('x'); // người ngoài
  const adm = await newUser('adm');
  await prisma.users.update({ where: { id: adm.id }, data: { role: 'ADMIN' } });

  console.log('--- Quyền truy cập và điều kiện');
  const g1 = await newGame(w, b, BLUNDER);
  const gActive = await newGame(w, b, ['e4'], 'ACTIVE');
  check((await call('GET', `/api/games/${g1}/analysis`)).status === 401, 'không token -> 401');
  check((await call('GET', `/api/games/${g1}/analysis`, x.token)).status === 403, 'người ngoài GET -> 403');
  check((await call('POST', `/api/games/${g1}/analysis`, x.token)).status === 403, 'người ngoài POST -> 403');
  check((await call('GET', `/api/games/${gActive}/analysis`, w.token)).status === 409 && (await call('POST', `/api/games/${gActive}/analysis`, w.token)).status === 409, 'ván chưa kết thúc -> 409');
  check((await call('GET', '/api/games/99999999/analysis', w.token)).status === 404, 'ván không tồn tại -> 404');
  check((await call('GET', '/api/games/abc/analysis', w.token)).status === 400, 'id sai -> 400');
  const none = await call('GET', `/api/games/${g1}/analysis`, w.token);
  check(none.status === 200 && none.body.data.status === 'NONE', 'chưa phân tích: status NONE');

  console.log('\n--- Phân tích có nước sai rõ ràng (AI tắt)');
  evalCalls = 0;
  const p = await call('POST', `/api/games/${g1}/analysis`, w.token);
  check(p.status === 200 && ['PENDING', 'DONE'].includes(p.body.data.status), 'POST nhận yêu cầu', p.body.data?.status);
  const d1 = await waitFor(w.token, g1, done);
  check(d1.status === 'DONE' && d1.result.moves.length === 4 && d1.result.evals.length === 5, 'xong: 4 nước, 5 điểm đánh giá');
  const m3 = d1.result.moves[2];
  check(m3.san === 'Qg4' && m3.label === 'blunder' && m3.loss > 200 && m3.color === 'white', 'Qg4 gắn nhãn sai lầm nghiêm trọng', JSON.stringify(m3));
  check(!!m3.bestSan && m3.bestSan !== 'Qg4', 'có nước tốt hơn dạng SAN', m3.bestSan);
  check(d1.result.moves[0].evalBefore === 0 && d1.result.moves[2].evalAfter <= -800 && d1.result.moves[3].label === 'best', 'điểm quy về góc nhìn Trắng; Bxg4 là nước tốt nhất');
  check(d1.result.white.blunder === 1 && d1.result.black.blunder === 0 && d1.result.white.accuracy < 70 && d1.result.black.accuracy > 90, 'tổng hợp: Trắng 1 sai lầm nặng, độ chính xác Trắng thấp / Đen cao', `${d1.result.white.accuracy}/${d1.result.black.accuracy}`);
  const row = await prisma.analyses.findUniqueOrThrow({ where: { game_id: g1 } });
  check(row.status === 'DONE' && row.engine_depth === 12 && row.white_accuracy === d1.result.white.accuracy && row.moves_eval !== null, 'lưu vào bảng analyses');
  check(d1.ai === undefined && d1.aiAvailable === false, 'AI tắt: vẫn có kết quả Stockfish, không có khối AI');

  console.log('\n--- Ván không có nước sai nặng');
  const g2 = await newGame(w, b, CLEAN);
  await call('POST', `/api/games/${g2}/analysis`, w.token);
  const d2 = await waitFor(w.token, g2, done);
  check(d2.status === 'DONE' && d2.result.white.accuracy >= 90 && d2.result.black.accuracy >= 90 && d2.result.white.blunder + d2.result.black.blunder + d2.result.white.mistake + d2.result.black.mistake === 0, 'độ chính xác cao, không có sai lầm', `${d2.result.white.accuracy}/${d2.result.black.accuracy}`);

  console.log('\n--- Cache');
  evalCalls = 0;
  const again = await call('POST', `/api/games/${g1}/analysis`, w.token);
  await sleep(300);
  check(again.status === 200 && again.body.data.status === 'DONE' && evalCalls === 0, 'POST lần hai trả luôn DONE, không chạy lại engine', `evalCalls=${evalCalls}`);
  check((await prisma.analyses.count({ where: { game_id: g1 } })) === 1, 'mỗi ván một bản phân tích');
  const adminView = await call('GET', `/api/games/${g1}/analysis`, adm.token);
  check(adminView.status === 200 && adminView.body.data.status === 'DONE', 'admin xem được');

  console.log('\n--- AI giả: JSON đúng');
  deps.provider = fakeProvider;
  const g3 = await newGame(w, b, BLUNDER);
  const r3 = await call('POST', `/api/games/${g3}/analysis`, w.token);
  check(r3.status === 200 && r3.body.data.aiAvailable === true, 'POST khi AI bật');
  const d3 = await waitFor(w.token, g3, (d) => done(d) && d.ai?.status !== 'PENDING');
  check(d3.status === 'DONE' && d3.ai?.status === 'DONE' && d3.ai.summary.includes('Trắng') && d3.ai.model === 'fake-model', 'có nhận xét AI');
  check(d3.ai.keyMoments.length === 1 && d3.ai.keyMoments[0].ply === 3, 'nước then chốt do AI bịa (ply 99) bị loại');
  check(d3.ai.tips.length === 3, 'lời khuyên tối đa 3');
  const prompt = prompts[prompts.length - 1];
  check(!prompt.includes(w.name) && !prompt.includes(b.name) && !prompt.includes('1. e4') && prompt.includes('Trắng') && prompt.includes('Qg4'), 'prompt không có tên người chơi hay PGN, có dữ liệu nước sai');
  const worst = JSON.parse(/\{"result".*\}/.exec(prompt)![0]).worstMoves as unknown[];
  check(worst.length <= 5, 'tối đa 5 nước sai gửi cho AI', String(worst.length));
  const log = await prisma.ai_usage_logs.findFirst({ where: { user_id: w.id, game_id: g3 }, orderBy: { id: 'desc' } });
  check(log?.status === 'ok' && log.tokens === 123 && log.task === 'analysis:fake-model', 'ghi ai_usage_logs (ok, token, model)');
  const callsBefore = aiCalls;
  await call('POST', `/api/games/${g3}/analysis`, w.token);
  await sleep(200);
  check(aiCalls === callsBefore, 'POST lại khi đã có AI: không gọi AI lần nữa');

  console.log('\n--- AI giả: JSON hỏng');
  aiMode = 'badThenGood';
  const g4 = await newGame(w, b, BLUNDER);
  await call('POST', `/api/games/${g4}/analysis`, w.token);
  const d4 = await waitFor(w.token, g4, (d) => done(d) && d.ai?.status !== 'PENDING');
  check(d4.status === 'DONE' && d4.ai?.status === 'DONE', 'hỏng một lần thì thử lại và thành công');
  aiMode = 'alwaysBad';
  const g5 = await newGame(w, b, BLUNDER);
  await call('POST', `/api/games/${g5}/analysis`, w.token);
  const d5 = await waitFor(w.token, g5, (d) => done(d) && d.ai?.status !== 'PENDING');
  check(d5.status === 'DONE' && d5.result.moves.length === 4 && d5.ai?.status === 'FAILED' && d5.ai.summary === undefined, 'hỏng cả hai lần: ai FAILED nhưng phần Stockfish vẫn DONE');
  const errLog = await prisma.ai_usage_logs.findFirst({ where: { user_id: w.id, game_id: g5 } });
  check(errLog?.status === 'error', 'ghi ai_usage_logs (error)');

  console.log('\n--- Giới hạn AI mỗi ngày');
  const lim = await newUser('lim');
  const gl1 = await newGame(lim, b, BLUNDER);
  const gl2 = await newGame(lim, b, BLUNDER);
  aiMode = 'good';
  deps.dailyLimit = 1;
  const l1 = await call('POST', `/api/games/${gl1}/analysis`, lim.token);
  await waitFor(lim.token, gl1, (d) => done(d) && d.ai?.status !== 'PENDING');
  const l2 = await call('POST', `/api/games/${gl2}/analysis`, lim.token);
  check(l1.status === 200 && l2.status === 429 && l2.body.error.code === 'AI_LIMIT_REACHED', 'vượt giới hạn -> 429 AI_LIMIT_REACHED', `${l1.status}/${l2.status}`);
  check(!!l2.body.data && ['PENDING', 'DONE'].includes(l2.body.data.status), '429 vẫn kèm dữ liệu phân tích');
  const dl2 = await waitFor(lim.token, gl2, done);
  check(dl2.status === 'DONE' && dl2.ai === undefined, 'vẫn có kết quả Stockfish, không có AI');
  check((await prisma.ai_usage_logs.count({ where: { user_id: lim.id, status: 'rate_limited' } })) === 1, 'ghi ai_usage_logs rate_limited');
  deps.dailyLimit = 3;

  console.log('\n--- Job lỗi, chạy lại, khởi động lại');
  deps.provider = null;
  const g6 = await newGame(w, b, BLUNDER);
  deps.evaluate = async () => {
    throw new Error('Stockfish hỏng giả lập');
  };
  await call('POST', `/api/games/${g6}/analysis`, w.token);
  const d6 = await waitFor(w.token, g6, done);
  check(d6.status === 'FAILED' && d6.error.includes('Stockfish hỏng'), 'job lỗi -> FAILED kèm lý do, server vẫn chạy', d6.error);
  deps.evaluate = fakeEvaluate;
  await call('POST', `/api/games/${g6}/analysis`, w.token);
  const d6b = await waitFor(w.token, g6, done);
  check(d6b.status === 'DONE', 'FAILED thì POST chạy lại được');

  const g7 = await newGame(w, b, CLEAN);
  await prisma.analyses.create({ data: { game_id: g7, status: 'PENDING' } }); // giả lập job dở dang khi server tắt
  const resumed = await resumeAnalyses();
  check(resumed >= 1, 'resumeAnalyses nhặt job PENDING', String(resumed));
  check((await waitFor(w.token, g7, done)).status === 'DONE', 'job dở dang được chạy tiếp');

  console.log('\n--- Ván tự phân tích khi kết thúc / ván máy / ván 0 nước');
  const g8 = await newGame(w, b, BLUNDER);
  await autoAnalyze(g8);
  const d8 = await waitFor(b.token, g8, done);
  check(d8.status === 'DONE' && d8.ai === undefined, 'autoAnalyze: tự có kết quả, không gọi AI');
  const g9 = await newGame(w, b, []);
  await call('POST', `/api/games/${g9}/analysis`, w.token);
  const d9 = await waitFor(w.token, g9, done);
  check(d9.status === 'DONE' && d9.result.moves.length === 0 && d9.result.white.accuracy === null, 'ván 0 nước: DONE, độ chính xác null');
  const gPve = await newGame(w, b, BLUNDER, 'FINISHED', 'PVE');
  check((await prisma.analyses.count({ where: { game_id: gPve } })) === 0, 'ván máy không tự phân tích');
  await call('POST', `/api/games/${gPve}/analysis`, w.token);
  check((await waitFor(w.token, gPve, done)).status === 'DONE', 'ván máy phân tích khi người chơi yêu cầu');

  console.log('\n--- Stockfish thật');
  let real = true;
  try {
    await stockfish.init();
  } catch (err) {
    real = false;
    console.log(`SKIP  không chạy được Stockfish (${err instanceof Error ? err.message : err}). Đặt STOCKFISH_PATH trong .env để chạy phần này.`);
  }
  if (real) {
    const r = await analyzeMoves(
      BLUNDER.map((san, i) => {
        const c = new Chess();
        BLUNDER.slice(0, i + 1).forEach((s) => c.move(s));
        const h = c.history({ verbose: true })[i];
        return { ply: i + 1, san, uci: h.from + h.to, fen: c.fen() };
      }),
      (fen, depth) => stockfish.evaluate(fen, { depth }),
      12,
    );
    check(r.moves[2].label === 'blunder', 'Stockfish thật: Qg4 là sai lầm nghiêm trọng', `${r.moves[2].loss}`);
    check(r.white.accuracy! < r.black.accuracy!, 'Stockfish thật: Trắng kém chính xác hơn Đen');
    await stockfish.close();
  }

  server.close();
}

main()
  .catch((err) => {
    failed++;
    console.error('LỖI:', err);
  })
  .finally(async () => {
    try {
      if (userIds.length) {
        const games = (await prisma.games.findMany({ where: { OR: [{ white_id: { in: userIds } }, { black_id: { in: userIds } }] }, select: { id: true } })).map((g) => g.id);
        await prisma.ai_usage_logs.deleteMany({ where: { user_id: { in: userIds } } });
        await prisma.analyses.deleteMany({ where: { game_id: { in: games } } });
        await prisma.moves.deleteMany({ where: { game_id: { in: games } } });
        await prisma.games.deleteMany({ where: { id: { in: games } } });
        await prisma.users.deleteMany({ where: { id: { in: userIds } } });
      }
    } catch (err) {
      console.error('Dọn dữ liệu thử thất bại:', err);
    }
    console.log(`\n${failed === 0 ? 'TẤT CẢ ĐỀU ĐẠT' : `CÓ ${failed} LỖI`} (${total} kiểm tra)`);
    await prisma.$disconnect();
    process.exit(failed === 0 ? 0 : 1);
  });
