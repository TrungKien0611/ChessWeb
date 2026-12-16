import { api } from './client';
import type { ApiResponse, User } from '../types';

export const updateUsernameApi = async (username: string) =>
  (await api.patch<ApiResponse<User>>('/users/me', { username })).data.data!;

export const changePasswordApi = async (body: { currentPassword: string; newPassword: string }) =>
  (await api.post<ApiResponse<{ changed: boolean }>>('/users/me/password', body)).data.data!;

export const getErrorCode = (err: unknown): string | undefined =>
  (err as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code;
