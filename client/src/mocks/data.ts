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

