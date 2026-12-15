import { Chess } from 'chess.js';
import type { EvaluateResult } from '../engine/stockfish';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATE_CP = 10_000; // chiếu hết quy đổi thành giá trị lớn
const CAP_CP = 1_000; // điểm lưu và dùng để tính mất điểm được cắt ở ±1000 để thế đã thắng chắc không bị phạt quá nặng
const ACCURACY_K = 200;

export type Label = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type Evaluator = (fen: string, depth: number) => Promise<EvaluateResult>;

export interface MoveInput {
  ply: number;
  san: string;
  uci: string;
  fen: string; // thế cờ sau nước này
}

export interface MoveEval {
  ply: number;
  san: string;
  color: 'white' | 'black';
  evalBefore: number; // centipawn, góc nhìn quân Trắng
  evalAfter: number;
  loss: number; // mức mất điểm của người vừa đi (≥ 0)
  label: Label;
  bestSan: string | null; // nước tốt nhất của máy tại thế đó
}

export interface SideSummary {
  accuracy: number | null; // 0-100, null nếu bên đó chưa đi nước nào
  best: number;
  good: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface AnalysisResult {
  depth: number;
  evals: number[]; // evals[ply] = điểm sau `ply` nước (evals[0] là thế ban đầu)
  moves: MoveEval[];
  white: SideSummary;
  black: SideSummary;
}

export const toCp = (r: EvaluateResult): number => {
  if (r.mate !== undefined) {
    if (r.mate === 0) return r.winner === 'white' ? MATE_CP : -MATE_CP;
    return r.mate > 0 ? MATE_CP - r.mate : -MATE_CP - r.mate;
  }
  return r.scoreCp ?? 0; // hòa cờ (hết nước đi không bị chiếu) không có điểm: coi như 0
};
const clamp = (cp: number) => Math.max(-CAP_CP, Math.min(CAP_CP, Math.round(cp)));

export const labelOf = (loss: number): Label => (loss <= 30 ? 'good' : loss <= 80 ? 'inaccuracy' : loss <= 200 ? 'mistake' : 'blunder');
/** Độ chính xác một nước: 100·e^(−loss/200). Độ chính xác của một bên là trung bình các nước của bên đó. */
export const moveAccuracy = (loss: number) => 100 * Math.exp(-loss / ACCURACY_K);

const bestSanOf = (fenBefore: string, uci: string | null | undefined): string | null => {
  if (!uci) return null;
  try {
    return new Chess(fenBefore).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
};

const summarize = (moves: MoveEval[]): SideSummary => {
  const count = (l: Label) => moves.filter((m) => m.label === l).length;
  const accuracy = moves.length ? Math.round((moves.reduce((s, m) => s + moveAccuracy(m.loss), 0) / moves.length) * 10) / 10 : null;
  return { accuracy, best: count('best'), good: count('good'), inaccuracy: count('inaccuracy'), mistake: count('mistake'), blunder: count('blunder') };
};

/** Đánh giá thế ban đầu và thế sau mỗi nước (N + 1 lần), rồi tính mất điểm, nhãn và độ chính xác. */
export async function analyzeMoves(moves: MoveInput[], evaluate: Evaluator, depth: number, onProgress?: (done: number, total: number) => void): Promise<AnalysisResult> {
  const fens = [START_FEN, ...moves.map((m) => m.fen)];
  const evals: number[] = [];
  const bestUci: (string | null | undefined)[] = [];
  for (let i = 0; i < fens.length; i++) {
    const r = await evaluate(fens[i], depth);
    evals.push(clamp(toCp(r)));
    bestUci.push(r.bestmove);
    onProgress?.(i + 1, fens.length);
  }

  const out: MoveEval[] = moves.map((m, i) => {
    const color = i % 2 === 0 ? 'white' : 'black';
    const before = evals[i];
    const after = evals[i + 1];
    const isBest = !!bestUci[i] && bestUci[i] === m.uci;
    const drop = color === 'white' ? before - after : after - before;
    const loss = isBest ? 0 : Math.max(0, drop);
    return {
      ply: m.ply,
      san: m.san,
      color,
      evalBefore: before,
      evalAfter: after,
      loss,
      label: isBest ? 'best' : labelOf(loss),
      bestSan: isBest ? m.san : bestSanOf(fens[i], bestUci[i]),
    };
  });
  return { depth, evals, moves: out, white: summarize(out.filter((m) => m.color === 'white')), black: summarize(out.filter((m) => m.color === 'black')) };
}
