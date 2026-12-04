export type Role = 'PLAYER' | 'ADMIN';

export interface User {
  id: number;
  username: string;
  email: string;
  role: Role;
  status: 'ACTIVE' | 'LOCKED';
  elo: number;
  wins: number;
  draws: number;
  losses: number;
  created_at: string;
}

export interface ApiError {
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  data: T | null;
  error: ApiError | null;
}