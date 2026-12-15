import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Socket } from 'socket.io-client';
import { meApi } from '../api/auth';
import { vi } from '../i18n/vi';
import { createSocket } from '../socket/socket';
import { useAuth } from './useAuth';

export type SocketStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

interface SocketContextValue {
  socket: Socket | null;
  status: SocketStatus;
  latency: number | null;
  error: string | null;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<SocketStatus>('disconnected');
  const [latency, setLatency] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    const s = createSocket();
    let timer: ReturnType<typeof setInterval> | undefined;

    const ping = () => {
      const t0 = Date.now();
      s.timeout(3000).emit('debug:ping', (err: Error | null) => {
        if (!err) setLatency(Date.now() - t0);
      });
    };

    s.on('connect', () => {
      setStatus('connected');
      setError(null);
      ping();
      timer = setInterval(ping, 5000);
    });
    s.on('disconnect', (reason) => {
      clearInterval(timer);
      if (reason === 'io server disconnect') meApi().catch(() => {}); // bị server ngắt (ví dụ khóa tài khoản): request này sẽ nhận ACCOUNT_LOCKED và đăng xuất
      setLatency(null);
      setStatus(s.active ? 'reconnecting' : 'disconnected');
    });
    s.on('connect_error', (err) => {
      if (err.message === 'ACCOUNT_LOCKED' || err.message === 'INVALID_TOKEN') meApi().catch(() => {}); // request này nhận mã lỗi và AuthProvider tự đăng xuất
      setError(vi.socketErrors[err.message] ?? vi.errors.network);
      setStatus(s.active ? 'reconnecting' : 'error');
    });

    setSocket(s);
    setStatus('connecting');
    s.connect();

    return () => {
      clearInterval(timer);
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setStatus('disconnected');
      setLatency(null);
      setError(null);
    };
  }, [userId]);

  const value = useMemo(() => ({ socket, status, latency, error }), [socket, status, latency, error]);
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket phải nằm trong SocketProvider');
  return ctx;
}