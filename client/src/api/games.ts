import axios from 'axios';
import { api } from './client';
import type { ApiResponse } from '../types';

export type Outcome = 'win' | 'loss' | 'draw';
export type HistoryFilter = 'all' | Outcome;

export interface GameListItem {
  id: number;
  mode: 'PVP' | 'PVE'; // PVE: đấu máy
  opponent: GamePlayer | null;
  color: 'white' | 'black';
  outcome: Outcome | null;
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  reason: string | null;
  timeControl: string;
  movesCount: number;
  rated: boolean;
  endedAt: string;
}

export interface HistoryPage {
  items: GameListItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface GamePlayer {
  id: number | null; // null: máy (Stockfish)
  username: string;
  elo: number | null;
  isBot: boolean;
}

export interface GameMove {
  ply: number;
  san: string;
  uci: string;
  fen: string; // thế cờ SAU nước đi này
  timeSpentMs: number | null;
  clockAfterMs: number | null;
}

export interface GameDetail {
  id: number;
  mode: string;
  white: GamePlayer | null;
  black: GamePlayer | null;
  myColor: 'white' | 'black' | null;
  outcome: Outcome | null;
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  reason: string | null;
  timeControl: string;
  rated: boolean;
  startedAt: string | null;
  endedAt: string | null;
  pgn: string | null;
  moves: GameMove[];
}

export interface UserStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  elo: number;
  rank: number | null; // hạng toàn cầu, null nếu chưa có ván xếp hạng
  recent: GameListItem[];
}

export const fetchHistory = async (params: { page: number; limit: number; result: HistoryFilter }) =>
  (await api.get<ApiResponse<HistoryPage>>('/games', { params })).data.data!;

export const fetchGame = async (id: number) => (await api.get<ApiResponse<GameDetail>>(`/games/${id}`)).data.data!;

export const fetchStats = async () => (await api.get<ApiResponse<UserStats>>('/users/me/stats')).data.data!;

/** Mã lỗi server trả về (FORBIDDEN, NOT_FOUND, GAME_NOT_FINISHED...), hoặc null. */
export const getErrorCode = (err: unknown): string | null =>
  axios.isAxiosError<ApiResponse<unknown>>(err) ? (err.response?.data?.error?.code ?? null) : null;
