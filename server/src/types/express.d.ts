export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: 'PLAYER' | 'ADMIN';
  status: 'ACTIVE' | 'LOCKED';
  elo: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}