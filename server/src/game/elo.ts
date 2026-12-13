// Elo chuẩn: K = 32, tối thiểu 100.
export const K_FACTOR = 32;
export const MIN_ELO = 100;

export interface EloSide {
  before: number;
  after: number;
  delta: number;
}

/** Điểm của bên trắng: 1 thắng, 0.5 hòa, 0 thua. Hai bên luôn có tổng thay đổi bằng nhau và trái dấu (trừ khi chạm sàn 100). */
export function computeElo(white: number, black: number, whiteScore: 0 | 0.5 | 1): { white: EloSide; black: EloSide } {
  const expectedWhite = 1 / (1 + 10 ** ((black - white) / 400));
  const change = Math.round(K_FACTOR * (whiteScore - expectedWhite));
  const side = (before: number, delta: number): EloSide => {
    const after = Math.max(MIN_ELO, before + delta);
    return { before, after, delta: after - before };
  };
  return { white: side(white, change), black: side(black, -change) };
}
