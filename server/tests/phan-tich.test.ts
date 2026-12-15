import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { START_FEN, analyzeMoves, labelOf, moveAccuracy, toCp } from '../src/analysis/analyzer';
import type { Evaluator, MoveInput } from '../src/analysis/analyzer';

/** Dựng danh sách nước đi (có FEN sau mỗi nước) từ các nước UCI. */
function nuocDi(ucis: string[]): MoveInput[] {
  const c = new Chess();
  return ucis.map((uci, i) => {
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { ply: i + 1, san: m.san, uci, fen: c.fen() };
  });
}

/** Engine giả: trả điểm đã định sẵn theo thứ tự gọi (thế ban đầu, sau nước 1, sau nước 2, ...). */
const engineGia = (kq: { cp?: number; best?: string; mate?: number; winner?: 'white' | 'black' }[]): Evaluator => {
  let i = 0;
  return async () => {
    const r = kq[i++];
    return { bestmove: r.best ?? null, scoreCp: r.cp, mate: r.mate, winner: r.winner };
  };
};

describe('Phân loại nước đi theo mức mất điểm', () => {
  it.each([
    [0, 'good'],
    [30, 'good'],
    [31, 'inaccuracy'],
    [80, 'inaccuracy'],
    [81, 'mistake'],
    [200, 'mistake'],
    [201, 'blunder'],
    [900, 'blunder'],
  ])('mất %i điểm được gắn nhãn %s', (loss, label) => {
    expect(labelOf(loss)).toBe(label);
  });

  it('chiếu hết được quy đổi ra giá trị lớn có dấu theo góc nhìn quân Trắng', () => {
    expect(toCp({ mate: 3 })).toBe(9997);
    expect(toCp({ mate: -3 })).toBe(-9997);
    expect(toCp({ mate: 0, winner: 'white' })).toBe(10_000);
    expect(toCp({ mate: 0, winner: 'black' })).toBe(-10_000);
    expect(toCp({ scoreCp: 45 })).toBe(45);
    expect(toCp({})).toBe(0); // thế hòa cờ không có điểm
  });

  it('độ chính xác một nước: 100 khi không mất điểm, giảm dần khi mất nhiều điểm', () => {
    expect(moveAccuracy(0)).toBe(100);
    expect(moveAccuracy(200)).toBeCloseTo(36.8, 1);
    expect(moveAccuracy(900)).toBeLessThan(2);
    expect(moveAccuracy(50)).toBeGreaterThan(moveAccuracy(100));
  });
});

describe('Phân tích cả ván với điểm giả', () => {
  it('đi toàn nước tốt nhất: không mất điểm, độ chính xác 100% cho cả hai bên', async () => {
    const moves = nuocDi(['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    const ev = engineGia([
      { cp: 30, best: 'e2e4' },
      { cp: 30, best: 'e7e5' },
      { cp: 25, best: 'g1f3' },
      { cp: 25, best: 'b8c6' },
      { cp: 28 },
    ]);
    const r = await analyzeMoves(moves, ev, 12);
    expect(r.moves.every((m) => m.loss === 0 && m.label === 'best')).toBe(true);
    expect(r.white).toMatchObject({ accuracy: 100, best: 2, blunder: 0 });
    expect(r.black).toMatchObject({ accuracy: 100, best: 2 });
    expect(r.evals).toHaveLength(5);
  });

  it('nước của Trắng làm điểm tụt 800: sai lầm nghiêm trọng, kèm nước tốt hơn dạng SAN', async () => {
    const moves = nuocDi(['e2e4', 'd7d5', 'd1g4', 'c8g4']);
    const ev = engineGia([{ cp: 30, best: 'e2e4' }, { cp: 30, best: 'd7d5' }, { cp: 0, best: 'e4d5' }, { cp: -800, best: 'c8g4' }, { cp: -800 }]);
    const r = await analyzeMoves(moves, ev, 12);
    const m = r.moves[2];
    expect(m).toMatchObject({ san: 'Qg4', color: 'white', evalBefore: 0, evalAfter: -800, loss: 800, label: 'blunder', bestSan: 'exd5' });
    expect(r.white.blunder).toBe(1);
    expect(r.white.accuracy!).toBeLessThan(r.black.accuracy!);
  });

  it('mất điểm của Đen tính theo góc nhìn của Đen (điểm quân Trắng tăng là Đen mất điểm)', async () => {
    const moves = nuocDi(['e2e4', 'e7e5']);
    const ev = engineGia([{ cp: 30, best: 'e2e4' }, { cp: 0, best: 'c7c5' }, { cp: 150 }]);
    const r = await analyzeMoves(moves, ev, 12);
    expect(r.moves[1]).toMatchObject({ color: 'black', loss: 150, label: 'mistake', bestSan: 'c5' });
  });

  it('nước làm điểm có lợi cho người đi thì mất 0 điểm, không bị trừ âm', async () => {
    const moves = nuocDi(['e2e4']);
    const r = await analyzeMoves(moves, engineGia([{ cp: 0, best: 'd2d4' }, { cp: 100 }]), 12);
    expect(r.moves[0].loss).toBe(0);
    expect(r.moves[0].label).toBe('good');
  });

  it('đi đúng nước máy chọn thì không mất điểm dù điểm hai thế lệch nhau do độ sâu', async () => {
    const moves = nuocDi(['e2e4']);
    const r = await analyzeMoves(moves, engineGia([{ cp: 50, best: 'e2e4' }, { cp: -40 }]), 12);
    expect(r.moves[0]).toMatchObject({ loss: 0, label: 'best', bestSan: 'e4' });
  });

  it('mất đúng 31 điểm là thiếu chính xác, đúng 81 điểm là sai lầm, đúng 201 điểm là sai lầm nghiêm trọng', async () => {
    for (const [drop, label] of [[31, 'inaccuracy'], [81, 'mistake'], [201, 'blunder']] as const) {
      const r = await analyzeMoves(nuocDi(['a2a3']), engineGia([{ cp: 100, best: 'e2e4' }, { cp: 100 - drop }]), 12);
      expect(r.moves[0].label).toBe(label);
    }
  });

  it('điểm bị cắt trong khoảng ±1000: bỏ lỡ thế thắng chắc không bị phạt hơn mức cắt', async () => {
    const moves = nuocDi(['a2a3']);
    const r = await analyzeMoves(moves, engineGia([{ mate: 3, best: 'e2e4' }, { mate: -3 }]), 12);
    expect(r.evals).toEqual([1000, -1000]);
    expect(r.moves[0].loss).toBe(2000);
  });

  it('chiếu hết ở thế cuối được tính là điểm cực đại cho bên thắng', async () => {
    const moves = nuocDi(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const ev = engineGia([{ cp: 0, best: 'e2e4' }, { cp: 0 }, { cp: 0 }, { cp: -500 }, { mate: 0, winner: 'black' }]);
    const r = await analyzeMoves(moves, ev, 12);
    expect(r.evals[4]).toBe(-1000);
    expect(r.moves[3].label).toBe('good');
  });

  it('ván không có nước đi: độ chính xác null, chỉ đánh giá thế ban đầu', async () => {
    const r = await analyzeMoves([], engineGia([{ cp: 20 }]), 12);
    expect(r.moves).toEqual([]);
    expect(r.white.accuracy).toBeNull();
    expect(r.black.accuracy).toBeNull();
    expect(r.evals).toEqual([20]);
  });

  it('báo tiến độ sau mỗi thế cờ và gọi engine với đúng FEN và độ sâu', async () => {
    const moves = nuocDi(['e2e4', 'e7e5']);
    const evaluate = vi.fn<Evaluator>(async () => ({ scoreCp: 0 }));
    const progress = vi.fn();
    await analyzeMoves(moves, evaluate, 14, progress);
    expect(evaluate.mock.calls.map((c) => c[0])).toEqual([START_FEN, moves[0].fen, moves[1].fen]);
    expect(evaluate.mock.calls.every((c) => c[1] === 14)).toBe(true);
    expect(progress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('engine lỗi giữa chừng thì phân tích ném lỗi (để job được đánh dấu FAILED)', async () => {
    const evaluate: Evaluator = vi.fn().mockResolvedValueOnce({ scoreCp: 0 }).mockRejectedValueOnce(new Error('Stockfish chết'));
    await expect(analyzeMoves(nuocDi(['e2e4']), evaluate, 12)).rejects.toThrow('Stockfish chết');
  });
});
