import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computeElo, K_FACTOR, MIN_ELO } from '../src/game/elo';
import { saveEnd } from '../src/game/persist';
import { den, T0, trang, vanMoi } from './helpers';

// Thay Prisma bằng bản giả ghi lại các lệnh, để kiểm tra logic "chỉ tính Elo một lần" mà không cần CSDL.
const db = vi.hoisted(() => {
  const state = { finishCalls: 0, finishResults: [] as number[], users: [] as unknown[], history: [] as unknown[] };
  const tx = {
    games: { updateMany: async () => ({ count: state.finishResults.shift() ?? 0 }) },
    $queryRaw: async () => [
      { id: 1, elo: 1200 },
      { id: 2, elo: 1200 },
    ],
    users: { update: async (a: unknown) => void state.users.push(a) },
    rating_history: { createMany: async (a: unknown) => void state.history.push(a) },
  };
  return { state, prisma: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
vi.mock('../src/utils/prisma', () => ({ prisma: db.prisma }));

describe('Công thức Elo', () => {
  it(`hai người cùng 1200, Trắng thắng: +16 / -16 (K = ${K_FACTOR})`, () => {
    const r = computeElo(1200, 1200, 1);
    expect(r.white).toEqual({ before: 1200, after: 1216, delta: 16 });
    expect(r.black).toEqual({ before: 1200, after: 1184, delta: -16 });
  });

  it('hai người cùng 1200, Đen thắng: Trắng -16, Đen +16', () => {
    const r = computeElo(1200, 1200, 0);
    expect([r.white.delta, r.black.delta]).toEqual([-16, 16]);
  });

  it('hai người cùng 1200 hòa: không ai đổi điểm', () => {
    const r = computeElo(1200, 1200, 0.5);
    expect([r.white.delta, r.black.delta]).toEqual([0, 0]);
  });

  it('chênh lệch lớn: người mạnh thắng chỉ được ít điểm (1600 thắng 1200: +3)', () => {
    const r = computeElo(1600, 1200, 1);
    expect([r.white.delta, r.black.delta]).toEqual([3, -3]);
  });

  it('chênh lệch lớn: người yếu thắng được nhiều điểm (1200 thắng 1600: +29)', () => {
    const r = computeElo(1200, 1600, 1);
    expect([r.white.delta, r.black.delta]).toEqual([29, -29]);
  });

  it('chênh lệch lớn mà hòa: người yếu hơn được cộng, người mạnh hơn bị trừ (1400 hòa 1200: -8 / +8)', () => {
    const r = computeElo(1400, 1200, 0.5);
    expect([r.white.delta, r.black.delta]).toEqual([-8, 8]);
  });

  it('Elo không bao giờ thấp hơn mức tối thiểu 100', () => {
    const r = computeElo(100, 1200, 0);
    expect(r.white.after).toBe(MIN_ELO);
    expect(r.white.delta).toBe(0);
    const r2 = computeElo(110, 110, 0); // thua sẽ bị trừ 16 nhưng chỉ còn trừ 10 để dừng ở 100
    expect(r2.white.after).toBe(MIN_ELO);
    expect(r2.white.delta).toBe(MIN_ELO - 110);
  });

  it('tổng thay đổi của hai bên bằng 0 với mọi cặp Elo thông thường và mọi kết quả', () => {
    for (let a = 300; a <= 2800; a += 100) {
      for (let b = 300; b <= 2800; b += 100) {
        for (const score of [0, 0.5, 1] as const) {
          const r = computeElo(a, b, score);
          expect(r.white.delta + r.black.delta, `${a} vs ${b} điểm ${score}`).toBe(0);
        }
      }
    }
  });

  it('người thắng không bao giờ bị trừ điểm và người thua không bao giờ được cộng', () => {
    for (let a = 400; a <= 2400; a += 200) {
      for (let b = 400; b <= 2400; b += 200) {
        const r = computeElo(a, b, 1);
        expect(r.white.delta).toBeGreaterThanOrEqual(0);
        expect(r.black.delta).toBeLessThanOrEqual(0);
      }
    }
  });
});

describe('Ghi kết quả và Elo vào CSDL (Prisma giả)', () => {
  beforeEach(() => {
    db.state.finishResults = [];
    db.state.users = [];
    db.state.history = [];
  });

  it('ván xếp hạng kết thúc: Elo hai bên được cập nhật và ghi rating_history', async () => {
    const s = vanMoi({ rated: true });
    s.resign(den.userId, T0 + 1000); // Trắng thắng
    db.state.finishResults = [1];
    const elo = await saveEnd(s);
    expect(elo?.white.delta).toBe(16);
    expect(elo?.black.delta).toBe(-16);
    expect(db.state.users).toHaveLength(2);
    expect(db.state.history).toHaveLength(1);
  });

  it('chỉ tính Elo một lần cho mỗi ván: lần ghi thứ hai (ván đã FINISHED) không đổi gì thêm', async () => {
    const s = vanMoi({ rated: true });
    s.resign(den.userId, T0 + 1000);
    db.state.finishResults = [1, 0]; // lần 1 chốt được ván, lần 2 không còn dòng ACTIVE nào để chốt
    expect(await saveEnd(s)).not.toBeNull();
    expect(db.state.users).toHaveLength(2);
    expect(await saveEnd(s)).toBeNull();
    expect(db.state.users).toHaveLength(2);
    expect(db.state.history).toHaveLength(1);
  });

  it('ván không xếp hạng không đổi Elo và không ghi rating_history', async () => {
    const s = vanMoi({ rated: false });
    s.resign(den.userId, T0 + 1000);
    db.state.finishResults = [1];
    expect(await saveEnd(s)).toBeNull();
    expect(db.state.users).toHaveLength(0);
    expect(db.state.history).toHaveLength(0);
  });

  it('hòa thỏa thuận giữa hai người 1200: Elo không đổi nhưng vẫn ghi lịch sử', async () => {
    const s = vanMoi({ rated: true });
    s.offerDraw(trang.userId);
    s.acceptDraw(den.userId, T0 + 1000);
    db.state.finishResults = [1];
    const elo = await saveEnd(s);
    expect([elo?.white.delta, elo?.black.delta]).toEqual([0, 0]);
    expect(db.state.history).toHaveLength(1);
  });
});
