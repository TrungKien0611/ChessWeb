import { api } from './client';
import type { GameListItem } from './games';
import type { ApiResponse } from '../types';

export interface LeaderboardEntry {
  rank: number | null;
  id: number;
  username: string;
  elo: number;
  games: number; // số ván xếp hạng
  winRate: number;
}

export interface LeaderboardPage {
  items: LeaderboardEntry[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  me: LeaderboardEntry | null; // rank null: chưa có ván xếp hạng
}

export interface Profile {
  id: number;
  username: string;
  joinedAt: string;
  elo: number;
  rank: number | null;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  recent: GameListItem[];
}

export interface RatingPoint {
  gameId: number;
  before: number;
  after: number;
  delta: number;
  at: string;
}

export const fetchLeaderboard = async (params: { page: number; limit: number }) =>
  (await api.get<ApiResponse<LeaderboardPage>>('/leaderboard', { params })).data.data!;

export const fetchProfile = async (id: number) => (await api.get<ApiResponse<Profile>>(`/users/${id}/profile`)).data.data!;

export const fetchRatingHistory = async (id: number, limit = 50) =>
  (await api.get<ApiResponse<{ items: RatingPoint[] }>>(`/users/${id}/rating-history`, { params: { limit } })).data.data!.items;
