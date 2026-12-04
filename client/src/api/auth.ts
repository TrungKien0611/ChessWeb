import { api } from './client';
import type { ApiResponse, User } from '../types';

interface AuthResult {
  token: string;
  user: User;
}

export const registerApi = async (body: { username: string; email: string; password: string }) =>
  (await api.post<ApiResponse<AuthResult>>('/auth/register', body)).data.data!;

export const loginApi = async (body: { login: string; password: string }) =>
  (await api.post<ApiResponse<AuthResult>>('/auth/login', { email: body.login, password: body.password })).data.data!;

export const meApi = async () => (await api.get<ApiResponse<{ user: User }>>('/auth/me')).data.data!.user;