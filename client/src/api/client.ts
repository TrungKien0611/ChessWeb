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

export const getErrorMessage = (err: unknown): string => {
  if (axios.isAxiosError<ApiResponse<unknown>>(err)) {
    if (err.response?.data?.error?.message) return err.response.data.error.message;
    if (!err.response) return vi.errors.network;
  }
  return vi.errors.generic;
};