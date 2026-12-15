import axios from 'axios';
import { vi } from '../i18n/vi';
import type { ApiResponse } from '../types';

export const TOKEN_KEY = 'token';

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api',
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Tài khoản bị khóa giữa chừng: server trả ACCOUNT_LOCKED cho mọi request có token -> AuthProvider đăng xuất
export const ACCOUNT_LOCKED_EVENT = 'auth:account-locked';
// Token hết hạn/không hợp lệ giữa chừng: AuthProvider đăng xuất và đưa về trang đăng nhập
export const SESSION_EXPIRED_EVENT = 'auth:session-expired';
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (axios.isAxiosError<ApiResponse<unknown>>(err) && err.config?.headers?.Authorization) {
      const code = err.response?.data?.error?.code;
      if (code === 'ACCOUNT_LOCKED') window.dispatchEvent(new Event(ACCOUNT_LOCKED_EVENT));
      else if (code === 'INVALID_TOKEN' || code === 'UNAUTHORIZED') window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    return Promise.reject(err);
  },
);

export const getErrorMessage = (err: unknown): string => {
  if (axios.isAxiosError<ApiResponse<unknown>>(err)) {
    if (err.response?.data?.error?.message) return err.response.data.error.message;
    if (!err.response) return vi.errors.network;
  }
  return vi.errors.generic;
};