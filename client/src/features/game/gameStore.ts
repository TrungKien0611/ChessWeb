import { useSyncExternalStore } from 'react';
import type { GameStart } from '../../types/game';

// Kho nhỏ trong bộ nhớ, giữ trạng thái giữa các trang: phòng đang chờ và ảnh chụp game:start.
// Tải lại trang (F5) làm mất kho này; khi đó ván được lấy lại từ server bằng game:rejoin / game:state.

export interface WaitingRoom {
  gameId: number;
  code: string;
}

let waiting: WaitingRoom | null = null;
const starts = new Map<number, GameStart>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const gameStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getWaiting: () => waiting,
  setWaiting(room: WaitingRoom | null) {
    waiting = room;
    notify();
  },
  saveStart(start: GameStart) {
    starts.set(start.gameId, start);
    waiting = null;
    notify();
  },
  getStart: (gameId: number) => starts.get(gameId),
  reset() {
    waiting = null;
    starts.clear();
    notify();
  },
};

export const useWaitingRoom = () => useSyncExternalStore(gameStore.subscribe, gameStore.getWaiting);
