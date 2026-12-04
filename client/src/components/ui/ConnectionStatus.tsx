import { useSocket } from '../../hooks/useSocket';
import type { SocketStatus } from '../../hooks/useSocket';

const LABEL: Record<SocketStatus, string> = {
  connecting: 'Đang kết nối...',
  connected: 'Đã kết nối',
  reconnecting: 'Đang kết nối lại...',
  disconnected: 'Mất kết nối',
  error: 'Lỗi kết nối',
};

const COLOR: Record<SocketStatus, string> = {
  connecting: 'bg-amber-400',
  connected: 'bg-green-500',
  reconnecting: 'bg-amber-400',
  disconnected: 'bg-slate-400',
  error: 'bg-red-500',
};

export function ConnectionStatus() {
  const { status, latency, error } = useSocket();
  return (
    <div className="flex items-center justify-center gap-2 text-sm text-slate-600">
      <span className={`h-2.5 w-2.5 rounded-full ${COLOR[status]}`} />
      <span>
        {LABEL[status]}
        {status === 'connected' && latency !== null && ` · ${latency} ms`}
        {error && status !== 'connected' && ` (${error})`}
      </span>
    </div>
  );
}