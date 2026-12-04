import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { TOKEN_KEY } from '../api/client';

export const createSocket = (): Socket =>
  io(import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:4000', {
    autoConnect: false,
    auth: (cb) => cb({ token: sessionStorage.getItem(TOKEN_KEY) }),
  });