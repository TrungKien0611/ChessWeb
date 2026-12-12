import { useEffect, useState } from 'react';
import type { Clocks, Color } from '../../types/game';

const TICK_MS = 100;
export const LOW_TIME_MS = 30_000;

/** Mốc đồng hồ nhận từ server. `offset` = giờ server − giờ máy, tính một lần mỗi khi nhận sự kiện. */
export interface ClockState {
  clocks: Clocks;
  serverTime: number;
  offset: number;
  running: Color | null; // bên đang bị tính giờ; null khi ván đã kết thúc
}

export const makeClock = (clocks: Clocks | null, serverTime: number, running: Color | null): ClockState | null =>
  clocks ? { clocks, serverTime, offset: serverTime - Date.now(), running } : null;

/** Mili giây -> "mm:ss"; dưới 10 giây thì thêm phần mười giây, ví dụ "00:09.4". */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000) {
    const tenths = Math.floor(safe / 100);
    return `00:0${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const total = Math.ceil(safe / 1000);
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/** Thời gian còn lại của hai bên. Bên đang đi đếm lùi cục bộ, tính theo giờ server nên không tin riêng giờ máy. */
export function useClock(state: ClockState | null): Clocks | null {
  const [, setTick] = useState(0);
  const running = state?.running ?? null;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setTick((n) => n + 1), TICK_MS);
    return () => clearInterval(id);
  }, [running, state]);

  if (!state) return null;
  const left = { ...state.clocks };
  if (state.running) {
    const elapsed = Math.max(0, Date.now() + state.offset - state.serverTime);
    left[state.running] = Math.max(0, left[state.running] - elapsed);
  }
  return left;
}
