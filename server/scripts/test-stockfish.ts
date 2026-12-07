import { EngineError, StockfishEngine, stockfish } from '../src/engine/stockfish';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATE_WHITE = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'; // Trắng chiếu hết bằng Qxf7#
const MATE_BLACK = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2'; // Đen chiếu hết bằng Qh4#
const MATED = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'; // Trắng đã bị chiếu hết
const OPENING = new Set('a2a3 a2a4 b2b3 b2b4 c2c3 c2c4 d2d3 d2d4 e2e3 e2e4 f2f3 f2f4 g2g3 g2g4 h2h3 h2h4 b1a3 b1c3 g1f3 g1h3'.split(' '));

let total = 0;
let failed = 0;
const check = (ok: boolean, label: string, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${detail ? ` -> ${detail}` : ''}`);
};
const timed = async <T>(fn: () => Promise<T>): Promise<[T, number]> => {
  const t = Date.now();
  const r = await fn();
  return [r, Date.now() - t];
};
const code = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return 'không lỗi';
  } catch (e) {
    return e instanceof EngineError ? e.code : String(e);
  }
};

async function main() {
  console.log('--- 1. init');
  const [, initMs] = await timed(() => stockfish.init());
  check(!!stockfish.pid, 'init: engine đã chạy', `${stockfish.name} (pid ${stockfish.pid}, ${initMs} ms)`);

  console.log('--- 2. bestMove ở thế ban đầu');
  const [b1, ms1] = await timed(() => stockfish.bestMove(START, { movetimeMs: 500 }));
  check(!!b1.bestmove && OPENING.has(b1.bestmove), 'bestMove trả nước đi hợp lệ', `${JSON.stringify(b1)} (${ms1} ms)`);
  const b2 = await stockfish.bestMove(START, { movetimeMs: 200, skillLevel: 3 });
  check(!!b2.bestmove && OPENING.has(b2.bestmove), 'bestMove với skillLevel 3', JSON.stringify(b2));

  console.log('--- 3. evaluate ở thế chiếu hết trong 1 nước (điểm theo góc nhìn quân Trắng)');
  const e1 = await stockfish.evaluate(MATE_WHITE, { depth: 10 });
  check(e1.mate === 1, 'Trắng đi, Trắng chiếu hết sau 1 nước -> mate = +1', JSON.stringify(e1));
  const e2 = await stockfish.evaluate(MATE_BLACK, { depth: 10 });
  check(e2.mate === -1, 'Đen đi, Đen chiếu hết sau 1 nước -> mate = -1 (góc nhìn Trắng)', JSON.stringify(e2));
  const e3 = await stockfish.evaluate(START, { depth: 8 });
  check(e3.scoreCp !== undefined && Math.abs(e3.scoreCp) < 100, 'thế ban đầu cân bằng (|cp| < 100)', JSON.stringify(e3));
  const e4 = await stockfish.evaluate(MATED, { depth: 5 });
  check(e4.mate === 0 && e4.winner === 'black', 'Trắng đã bị chiếu hết -> mate = 0, Đen thắng', JSON.stringify(e4));
  const b3 = await stockfish.bestMove(MATED, { movetimeMs: 100 });
  check(b3.bestmove === null, 'thế hết nước đi -> bestmove = null', JSON.stringify(b3));

  console.log('--- 4. hàng đợi: 3 yêu cầu cùng lúc');
  const t0 = Date.now();
  const done: Record<string, number> = {};
  const mark = <T>(name: string, p: Promise<T>) => p.then((r) => ((done[name] = Date.now() - t0), r));
  const [r1, r2, r3] = await Promise.all([
    mark('A', stockfish.bestMove(START, { movetimeMs: 600 })),
    mark('B', stockfish.evaluate(MATE_WHITE, { depth: 10 })),
    mark('C', stockfish.bestMove(MATE_BLACK, { movetimeMs: 300 })),
  ]);
  console.log(`     A (bestMove thế đầu, 600 ms)   = ${JSON.stringify(r1)}  xong lúc ${done.A} ms`);
  console.log(`     B (evaluate Trắng chiếu hết)   = ${JSON.stringify(r2)}  xong lúc ${done.B} ms`);
  console.log(`     C (bestMove Đen chiếu hết)     = ${JSON.stringify(r3)}  xong lúc ${done.C} ms`);
  check(!!r1.bestmove && OPENING.has(r1.bestmove), 'A: nước đi mở đầu hợp lệ (không lẫn kết quả)');
  check(r2.mate === 1, 'B: mate = +1 (không lẫn kết quả)');
  check(r3.bestmove === 'd8h4', 'C: Qh4# (không lẫn kết quả)');
  // B và C tự chúng chỉ mất vài ms, nhưng phải đợi A (600 ms) xong rồi mới chạy
  check(done.A >= 590 && done.B >= done.A && done.C >= done.B, 'chạy lần lượt A -> B -> C (B, C phải đợi A)');

  console.log('--- 5. timeout rồi tự khởi động lại');
  const err = await code(() => stockfish.bestMove(START, { movetimeMs: 3000, timeoutMs: 300 }));
  check(err === 'TIMEOUT', 'quá hạn -> lỗi TIMEOUT', err);
  const b4 = await stockfish.bestMove(START, { movetimeMs: 200 });
  check(!!b4.bestmove && OPENING.has(b4.bestmove), 'yêu cầu kế tiếp vẫn chạy (đã tự khởi động lại)', JSON.stringify(b4));

  console.log('--- 6. tiến trình bị chết thì tự khởi động lại');
  const pid = stockfish.pid;
  process.kill(pid!);
  await new Promise((r) => setTimeout(r, 300));
  const b5 = await stockfish.bestMove(START, { movetimeMs: 200 });
  check(!!b5.bestmove && stockfish.pid !== pid, 'sau khi bị kill vẫn trả kết quả', `pid ${pid} -> ${stockfish.pid}`);

  console.log('--- 7. báo lỗi rõ ràng');
  const e5 = await code(() => new StockfishEngine('').init());
  check(e5 === 'NOT_CONFIGURED', 'thiếu STOCKFISH_PATH -> NOT_CONFIGURED', e5);
  let msg = '';
  try {
    await new StockfishEngine('engines/khong-co-file.exe').init();
  } catch (e) {
    msg = e instanceof EngineError ? `${e.code}: ${e.message}` : String(e);
  }
  check(msg.startsWith('NOT_FOUND'), 'sai đường dẫn -> NOT_FOUND', msg);
  const e6 = await code(() => stockfish.bestMove('khong phai fen', { movetimeMs: 100 }));
  check(e6 === 'BAD_INPUT', 'FEN sai -> BAD_INPUT', e6);
  const e7 = await code(() => stockfish.bestMove(START, { movetimeMs: 100, skillLevel: 99 }));
  check(e7 === 'BAD_INPUT', 'skillLevel ngoài 0-20 -> BAD_INPUT', e7);

  await stockfish.close();
  console.log(`\nKết quả: ${total - failed}/${total} đạt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error('\nLỖI KHÔNG BẮT ĐƯỢC:', e instanceof EngineError ? `${e.code}: ${e.message}` : e);
  await stockfish.close().catch(() => undefined);
  process.exit(1);
});
