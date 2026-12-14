// Mức độ đấu máy. Chỉnh độ khó ở ĐÂY: skill là khoảng Skill Level của Stockfish (0-20, mỗi nước chọn ngẫu nhiên trong khoảng),
// movetimeMs là thời gian nghĩ tối đa cho mỗi nước.
export type EngineLevel = 'easy' | 'medium' | 'hard';

export const ENGINE_LEVEL_KEYS: [EngineLevel, ...EngineLevel[]] = ['easy', 'medium', 'hard'];

export const ENGINE_LEVELS: Record<EngineLevel, { db: 'EASY' | 'MEDIUM' | 'HARD'; label: string; skill: [number, number]; movetimeMs: number }> = {
  easy: { db: 'EASY', label: 'Dễ', skill: [1, 3], movetimeMs: 200 },
  medium: { db: 'MEDIUM', label: 'Trung bình', skill: [8, 10], movetimeMs: 600 },
  hard: { db: 'HARD', label: 'Khó', skill: [16, 18], movetimeMs: 1200 },
};

/** Độ trễ ngẫu nhiên trước mỗi nước của máy cho tự nhiên (tính vào đồng hồ của máy). */
export const BOT_DELAY_MS: [number, number] = [300, 800];

export const engineName = (level: EngineLevel) => `Stockfish (${ENGINE_LEVELS[level].label})`;

export const levelFromDb = (db: string): EngineLevel => ENGINE_LEVEL_KEYS.find((k) => ENGINE_LEVELS[k].db === db) ?? 'easy';
