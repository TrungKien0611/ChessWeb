// Bộ thời gian: khóa "phút+giây thưởng". Bộ '0.1+0' (6 giây) chỉ có khi không chạy production, dùng cho kiểm thử.
const PROD_KEYS = ['3+2', '5+0', '10+0'] as const;
const DEV_KEYS = ['0.1+0'] as const;

export type TimeControl = (typeof PROD_KEYS)[number] | (typeof DEV_KEYS)[number];

export const TIME_CONTROL_KEYS: [TimeControl, ...TimeControl[]] = [...PROD_KEYS, ...(process.env.NODE_ENV === 'production' ? [] : DEV_KEYS)];

/** Đổi khóa bộ thời gian ra mili-giây. */
export const parseTimeControl = (key: TimeControl): { baseMs: number; incMs: number } => {
  const [minutes, seconds] = key.split('+').map(Number);
  return { baseMs: Math.round(minutes * 60_000), incMs: Math.round(seconds * 1000) };
};
