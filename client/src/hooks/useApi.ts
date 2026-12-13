import { useEffect, useState } from 'react';

interface State<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
}

/** Gọi API khi `key` đổi; có reload() để thử lại. */
export function useApi<T>(fetcher: () => Promise<T>, key: string) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetcher().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (error) => alive && setState((s) => ({ ...s, error, loading: false })),
    );
    return () => {
      alive = false;
    };
  }, [key, tick]);

  return { ...state, reload: () => setTick((n) => n + 1) };
}
