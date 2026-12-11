import { useSyncExternalStore } from 'react';
import type { GameStart } from '../../types/game';

// Kho nhỏ trong bộ nhớ, giữ trạng thái giữa các trang: phòng đang chờ và ảnh chụp game:start.
// Chưa có game:rejoin nên tải lại trang (F5) sẽ mất dữ liệu này.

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
