import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { computeElo } from './elo';
import { ENGINE_LEVELS } from './engineLevels';
import type { EngineLevel } from './engineLevels';
import type { EloSide } from './elo';
import type { Color, GameSession, MoveOutcome, ResultCode, TimeControl } from './GameSession';
import { parseTimeControl } from './timeControls';

// Ghi CSDL cho ván cờ (bảng games, moves). Tên cột và enum đúng database.sql.

const RESULT = { '1-0': 'WHITE_WIN', '0-1': 'BLACK_WIN', '1/2-1/2': 'DRAW' } as const satisfies Record<ResultCode, string>;
const at = (ms: number | null) => (ms === null ? null : new Date(ms));

/** Cột games phải cập nhật khi đồng hồ/thế cờ thay đổi. */
const liveFields = (s: GameSession) => {
  const clocks = s.storedClocks;
  return { fen: s.fen, white_time_ms: clocks.white, black_time_ms: clocks.black, turn_started_at: at(s.turnStartedAt) };
};

/** Thêm cột khi ván kết thúc: kết quả, lý do, PGN, giờ kết thúc. */
const finishFields = (s: GameSession) => ({
  status: 'FINISHED' as const,
  result: RESULT[s.end!.result],
  end_reason: s.end!.reason,
  pgn: s.pgn(),
  ended_at: at(s.endedAt),
});

/** Tạo bản ghi ván ở trạng thái WAITING khi tạo phòng; id của bảng chính là gameId. */
export const insertWaitingGame = (d: { code: string; timeControl: TimeControl; rated: boolean; creatorId: number; creatorColor: Color }) => {
  const { baseMs, incMs } = parseTimeControl(d.timeControl);
  return prisma.games.create({
    data: {
      mode: 'PVP',
      [d.creatorColor === 'white' ? 'white_id' : 'black_id']: d.creatorId,
      base_time_ms: baseMs,
      increment_ms: incMs,
      is_rated: d.rated,
      status: 'WAITING',
      room_code: d.code,
      white_time_ms: baseMs,
      black_time_ms: baseMs,
    },
    select: { id: true },
  });
};

/** Ván người với máy: ACTIVE ngay. Bên của máy để trống (white_id hoặc black_id là NULL), không xếp hạng. */
export const insertEngineGame = (d: { timeControl: TimeControl; level: EngineLevel; humanId: number; humanColor: Color }) => {
  const { baseMs, incMs } = parseTimeControl(d.timeControl);
  const now = new Date();
  return prisma.games.create({
    data: {
      mode: 'PVE',
      engine_level: ENGINE_LEVELS[d.level].db,
      [d.humanColor === 'white' ? 'white_id' : 'black_id']: d.humanId,
      base_time_ms: baseMs,
      increment_ms: incMs,
      is_rated: false,
      status: 'ACTIVE',
      white_time_ms: baseMs,
      black_time_ms: baseMs,
      started_at: now,
      turn_started_at: now,
    },
    select: { id: true },
  });
};

/** Đối thủ vào phòng: ván chuyển sang ACTIVE. */
export const markStarted = (s: GameSession) =>
  prisma.games.update({
    where: { id: s.gameId },
    data: { white_id: s.players.white!.userId, black_id: s.players.black!.userId, status: 'ACTIVE', started_at: at(s.startedAt), ...liveFields(s) },
  });

/** Hủy phòng đang chờ. */
export const abortWaitingGame = (gameId: number) =>
  prisma.games.updateMany({ where: { id: gameId, status: 'WAITING' }, data: { status: 'ABORTED', ended_at: new Date() } });

export interface EloChange {
  white: EloSide;
  black: EloSide;
}

type Tx = Prisma.TransactionClient;

/**
 * Ghi kết quả ván và (nếu ván xếp hạng) cập nhật Elo, thắng/hòa/thua, rating_history, tất cả trong transaction `tx`.
 * Chỉ ván đang ACTIVE mới được chốt: nếu đã FINISHED rồi thì không tính Elo lần nữa (trả null).
 */
const finishInTx = async (tx: Tx, s: GameSession, live: object): Promise<{ elo: EloChange | null; changed: boolean }> => {
  const done = await tx.games.updateMany({ where: { id: s.gameId, status: 'ACTIVE' }, data: { ...live, ...finishFields(s) } });
  if (done.count === 0) return { elo: null, changed: false };
  const white = s.players.white;
  const black = s.players.black;
  if (!s.rated || !white || !black) return { elo: null, changed: true };

  // Khóa hai dòng users theo thứ tự id để hai ván cùng lúc không làm lệch Elo hay gây deadlock
  const rows = await tx.$queryRaw<{ id: number; elo: number }[]>(Prisma.sql`SELECT id, elo FROM users WHERE id IN (${white.userId}, ${black.userId}) ORDER BY id FOR UPDATE`);
  const current = (id: number) => rows.find((r) => r.id === id)!.elo;
  const result = s.end!.result;
  const elo = computeElo(current(white.userId), current(black.userId), result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5);

  for (const [color, userId] of [['white', white.userId], ['black', black.userId]] as const) {
    const mine = result === '1/2-1/2' ? 'draws' : (result === '1-0') === (color === 'white') ? 'wins' : 'losses';
    await tx.users.update({ where: { id: userId }, data: { elo: elo[color].after, [mine]: { increment: 1 } } });
  }
  await tx.rating_history.createMany({
    data: [
      { user_id: white.userId, game_id: s.gameId, elo_before: elo.white.before, elo_after: elo.white.after },
      { user_id: black.userId, game_id: s.gameId, elo_before: elo.black.before, elo_after: elo.black.after },
    ],
  });
  return { elo, changed: true };
};

/** Một nước đi: ghi moves và cập nhật games trong cùng một transaction (kèm kết quả và Elo nếu nước này kết thúc ván). Trả về Elo mới nếu có. */
export const saveMove = (s: GameSession, o: MoveOutcome): Promise<EloChange | null> =>
  prisma.$transaction(async (tx) => {
    await tx.moves.create({
      data: { game_id: s.gameId, ply: o.move.ply, san: o.move.san, uci: o.move.uci, fen_after: o.move.fen, time_spent_ms: o.timeSpentMs, clock_after_ms: o.clockAfterMs },
    });
    if (!s.end) {
      await tx.games.update({ where: { id: s.gameId }, data: liveFields(s) });
      return null;
    }
    return (await finishInTx(tx, s, liveFields(s))).elo;
  });

/** Ván kết thúc không qua nước đi (hết giờ, đầu hàng, thỏa thuận hòa, bỏ ván). Trả về Elo mới nếu có. */
export const saveEnd = (s: GameSession): Promise<EloChange | null> => prisma.$transaction(async (tx) => (await finishInTx(tx, s, liveFields(s))).elo);

/** Lúc server khởi động: phòng chờ của lần chạy trước không còn ai giữ nên đóng lại (ván ACTIVE được khôi phục, xem loadActiveGames). */
export const abortOrphans = async (): Promise<number> => {
  const r = await prisma.games.updateMany({ where: { status: 'WAITING' }, data: { status: 'ABORTED', ended_at: new Date() } });
  return r.count;
};

/** Đóng một ván không khôi phục được. */
export const abortGame = (gameId: number) =>
  prisma.games.updateMany({ where: { id: gameId, status: { in: ['WAITING', 'ACTIVE'] } }, data: { status: 'ABORTED', ended_at: new Date(), turn_started_at: null } });

/** Các ván PvP đang ACTIVE trong CSDL, kèm nước đi và người chơi, để dựng lại trong bộ nhớ. */
export const loadActiveGames = () =>
  prisma.games.findMany({
    where: { status: 'ACTIVE' }, // cả ván người với người (PVP) và đấu máy (PVE)
    include: {
      moves: { orderBy: { ply: 'asc' }, select: { uci: true } },
      users_games_white_idTousers: { select: { id: true, username: true, elo: true } },
      users_games_black_idTousers: { select: { id: true, username: true, elo: true } },
    },
  });
