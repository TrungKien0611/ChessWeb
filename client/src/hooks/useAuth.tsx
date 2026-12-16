import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ACCOUNT_LOCKED_EVENT, SESSION_EXPIRED_EVENT, TOKEN_KEY } from '../api/client';
import { vi } from '../i18n/vi';
import { loginApi, meApi, registerApi } from '../api/auth';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (login: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  updateUser: (user: User) => void; // cập nhật ngay thông tin hiển thị (đổi tên)
  refresh: () => Promise<void>; // tải lại thông tin người dùng (Elo mới sau ván)
  notice: string; // thông báo ở trang đăng nhập (ví dụ: tài khoản bị khóa)
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(() => !!sessionStorage.getItem(TOKEN_KEY));

  useEffect(() => {
    if (!sessionStorage.getItem(TOKEN_KEY)) return;
    meApi()
      .then(setUser)
      .catch(() => sessionStorage.removeItem(TOKEN_KEY)) // lỗi 401 đã được interceptor báo qua SESSION_EXPIRED_EVENT
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onLocked = () => {
      sessionStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setNotice(vi.auth.accountLocked);
    };
    const onExpired = () => {
      sessionStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setNotice(vi.auth.sessionExpired);
    };
    window.addEventListener(ACCOUNT_LOCKED_EVENT, onLocked);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => {
      window.removeEventListener(ACCOUNT_LOCKED_EVENT, onLocked);
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    };
  }, []);

  const login = useCallback(async (login: string, password: string) => {
    setNotice('');
    const res = await loginApi({ login, password });
    sessionStorage.setItem(TOKEN_KEY, res.token);
    setUser(res.user);
  }, []);

  const register = useCallback(async (username: string, email: string, password: string) => {
    setNotice('');
    const res = await registerApi({ username, email, password });
    sessionStorage.setItem(TOKEN_KEY, res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!sessionStorage.getItem(TOKEN_KEY)) return;
    try {
      setUser(await meApi());
    } catch {
      // giữ thông tin cũ nếu lỗi mạng
    }
  }, []);

  const value = useMemo(() => ({ user, loading, login, register, logout, refresh, updateUser: setUser, notice }), [user, loading, login, register, logout, refresh, notice]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider');
  return ctx;
}