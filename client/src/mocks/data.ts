// Dữ liệu giả để dựng giao diện. Sau này thay bằng API.
export type Result = 'win' | 'draw' | 'loss';

export interface GameRow {
  id: number;
  opponent: string;
  color: 'white' | 'black';
  result: Result;
  reason: string;
  timeControl: string;
  eloChange: number;
  date: string;
}

export const playerStats = { games: 86, wins: 46, draws: 8, losses: 32, rank: 128, totalPlayers: 1050, eloWeek: 24, gamesMonth: 12 };

const eloDeltas = [-48, -40, -52, -30, -36, -12, -20, -4, -10, 8, -6, 14, 6, 0];
const eloDays = ['21/11', '22/11', '23/11', '24/11', '26/11', '27/11', '28/11', '29/11', '30/11', '01/12', '02/12', '03/12', '04/12', '05/12'];
export const eloHistory = (current: number) => eloDeltas.map((d, i) => ({ label: eloDays[i], elo: current + d }));

export const gameHistory: GameRow[] = [
  { id: 41, opponent: 'Minh_Hoang', color: 'white', result: 'win', reason: 'checkmate', timeControl: '3+2', eloChange: 8, date: '04/12/2026' },
  { id: 40, opponent: 'Lan_Anh', color: 'black', result: 'loss', reason: 'timeout', timeControl: '5+0', eloChange: -9, date: '03/12/2026' },
  { id: 39, opponent: 'ThanhTung', color: 'white', result: 'win', reason: 'resign', timeControl: '10+0', eloChange: 12, date: '02/12/2026' },
  { id: 38, opponent: 'HaiDang', color: 'black', result: 'draw', reason: 'agreement', timeControl: '5+0', eloChange: 1, date: '01/12/2026' },
  { id: 37, opponent: 'Bao_Chau', color: 'white', result: 'win', reason: 'checkmate', timeControl: '3+2', eloChange: 10, date: '30/11/2026' },
  { id: 36, opponent: 'QuocViet', color: 'black', result: 'loss', reason: 'checkmate', timeControl: '10+0', eloChange: -11, date: '29/11/2026' },
  { id: 35, opponent: 'Thu_Ha', color: 'white', result: 'draw', reason: 'stalemate', timeControl: '5+0', eloChange: 0, date: '28/11/2026' },
  { id: 34, opponent: 'DucAnh', color: 'black', result: 'win', reason: 'timeout', timeControl: '3+2', eloChange: 9, date: '27/11/2026' },
];

export const leaderboard = [
  { rank: 1, username: 'GrandMaster_VN', elo: 2104, wins: 212, draws: 40, losses: 61 },
  { rank: 2, username: 'Lan_Anh', elo: 2051, wins: 190, draws: 35, losses: 70 },
  { rank: 3, username: 'Minh_Hoang', elo: 1987, wins: 175, draws: 30, losses: 82 },
  { rank: 4, username: 'ThanhTung', elo: 1932, wins: 160, draws: 28, losses: 90 },
  { rank: 5, username: 'Bao_Chau', elo: 1890, wins: 148, draws: 25, losses: 88 },
  { rank: 6, username: 'HaiDang', elo: 1844, wins: 133, draws: 22, losses: 91 },
  { rank: 7, username: 'QuocViet', elo: 1801, wins: 120, draws: 20, losses: 95 },
  { rank: 8, username: 'Thu_Ha', elo: 1766, wins: 111, draws: 19, losses: 99 },
  { rank: 9, username: 'DucAnh', elo: 1729, wins: 104, draws: 17, losses: 102 },
  { rank: 10, username: 'Phuong_Nam', elo: 1695, wins: 98, draws: 15, losses: 105 },
];

export const adminStats = { totalUsers: 128, newUsersWeek: 9, activeGames: 7, gamesToday: 42, analyzed: 310 };

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  role: 'PLAYER' | 'ADMIN';
  elo: number;
  status: 'ACTIVE' | 'LOCKED';
  createdAt: string;
}

export const adminUsers: AdminUser[] = [
  { id: 1, username: 'admin', email: 'admin@chess.local', role: 'ADMIN', elo: 1200, status: 'ACTIVE', createdAt: '01/12/2026' },
  { id: 2, username: 'player1', email: 'player1@chess.local', role: 'PLAYER', elo: 1248, status: 'ACTIVE', createdAt: '01/12/2026' },
  { id: 3, username: 'player2', email: 'player2@chess.local', role: 'PLAYER', elo: 1175, status: 'ACTIVE', createdAt: '01/12/2026' },
  { id: 4, username: 'player3', email: 'player3@chess.local', role: 'PLAYER', elo: 1310, status: 'LOCKED', createdAt: '01/12/2026' },
  { id: 5, username: 'Minh_Hoang', email: 'minh.hoang@example.com', role: 'PLAYER', elo: 1987, status: 'ACTIVE', createdAt: '02/12/2026' },
  { id: 6, username: 'Lan_Anh', email: 'lan.anh@example.com', role: 'PLAYER', elo: 2051, status: 'ACTIVE', createdAt: '02/12/2026' },
  { id: 7, username: 'ThanhTung', email: 'thanh.tung@example.com', role: 'PLAYER', elo: 1932, status: 'ACTIVE', createdAt: '03/12/2026' },
];

export interface AdminGame {
  id: number;
  mode: 'PVP' | 'PVE';
  white: string | null;
  black: string | null;
  timeControl: string;
  status: 'WAITING' | 'ACTIVE' | 'FINISHED' | 'ABORTED';
  startedAt: string;
}

export const adminGames: AdminGame[] = [
  { id: 48, mode: 'PVP', white: 'Minh_Hoang', black: 'Lan_Anh', timeControl: '3+2', status: 'ACTIVE', startedAt: '04/12/2026 20:41' },
  { id: 47, mode: 'PVE', white: 'player1', black: null, timeControl: '10+0', status: 'ACTIVE', startedAt: '04/12/2026 20:30' },
  { id: 46, mode: 'PVP', white: 'ThanhTung', black: null, timeControl: '5+0', status: 'WAITING', startedAt: '04/12/2026 19:58' },
  { id: 45, mode: 'PVP', white: 'player2', black: 'player3', timeControl: '5+0', status: 'FINISHED', startedAt: '04/12/2026 19:10' },
  { id: 44, mode: 'PVP', white: 'HaiDang', black: 'Bao_Chau', timeControl: '10+0', status: 'ABORTED', startedAt: '04/12/2026 18:22' },
];

export const auditLogs = [
  { id: 6, time: '04/12/2026 20:12', actor: 'admin', action: 'ABORT_GAME', detail: 'Ván #44 bị treo quá 30 phút' },
  { id: 5, time: '04/12/2026 19:40', actor: 'admin', action: 'LOCK_USER', detail: 'player3: chat xúc phạm trong ván' },
  { id: 4, time: '03/12/2026 21:05', actor: 'admin', action: 'RESET_PASSWORD', detail: 'player2: người dùng quên mật khẩu' },
  { id: 3, time: '03/12/2026 10:18', actor: 'admin', action: 'UNLOCK_USER', detail: 'Minh_Hoang: đã hết thời hạn khóa' },
  { id: 2, time: '02/12/2026 16:44', actor: 'admin', action: 'CHANGE_ROLE', detail: 'admin: đặt vai trò Quản trị viên' },
  { id: 1, time: '02/12/2026 09:02', actor: 'admin', action: 'LOCK_USER', detail: 'spam_bot01: tài khoản spam' },
];
