import { api } from './client';
import type { ApiResponse, Role } from '../types';

export interface Paged<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type UserStatus = 'ACTIVE' | 'LOCKED';
export type AdminGameStatus = 'WAITING' | 'ACTIVE' | 'FINISHED' | 'ABORTED';
export type AuditAction = 'user.lock' | 'user.unlock' | 'user.reset_password' | 'game.cancel';
export const AUDIT_ACTIONS: AuditAction[] = ['user.lock', 'user.unlock', 'user.reset_password', 'game.cancel'];

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  role: Role;
  elo: number;
  status: UserStatus;
  createdAt: string;
  gamesCount: number;
}

export interface AdminGameSide {
  id: number | null;
  username: string;
  isBot: boolean;
}

export interface AdminGame {
  id: number;
  white: AdminGameSide | null;
  black: AdminGameSide | null;
  status: AdminGameStatus;
  mode: 'PVP' | 'PVE';
  timeControl: string;
  rated: boolean;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  result: string | null;
  endReason: string | null;
}

export interface DayCount {
  day: string; // YYYY-MM-DD
  count: number;
}

export interface AdminStats {
  totalUsers: number;
  onlineUsers: number;
  totalGames: number;
  activeGames: number;
  gamesToday: number;
  lockedUsers: number;
  newUsersByDay: DayCount[];
  gamesByDay: DayCount[];
}

export interface AuditLog {
  id: number;
  action: string;
  admin: { id: number; username: string } | null;
  targetType: 'user' | 'game' | null;
  targetId: number | null;
  targetName: string | null;
  reason: string | null;
  ip: string | null;
  createdAt: string;
}

export const fetchAdminStats = async () => (await api.get<ApiResponse<AdminStats>>('/admin/stats')).data.data!;

export const fetchAdminUsers = async (params: { page: number; limit: number; q?: string; role?: string; status?: string }) =>
  (await api.get<ApiResponse<Paged<AdminUser>>>('/admin/users', { params })).data.data!;

export const lockUser = async (id: number, reason: string) => (await api.post(`/admin/users/${id}/lock`, { reason })).data;
export const unlockUser = async (id: number) => (await api.post(`/admin/users/${id}/unlock`, {})).data;
export const resetUserPassword = async (id: number) =>
  (await api.post<ApiResponse<{ id: number; tempPassword: string }>>(`/admin/users/${id}/reset-password`)).data.data!;

export const fetchAdminGames = async (params: { page: number; limit: number; q?: string; status?: string }) =>
  (await api.get<ApiResponse<Paged<AdminGame>>>('/admin/games', { params })).data.data!;

export const cancelAdminGame = async (id: number, reason: string) => (await api.post(`/admin/games/${id}/cancel`, { reason })).data;

export const fetchAuditLogs = async (params: { page: number; limit: number; action?: string }) =>
  (await api.get<ApiResponse<Paged<AuditLog>>>('/admin/audit-logs', { params })).data.data!;
