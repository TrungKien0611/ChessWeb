import { useSocket } from '../../hooks/useSocket';
import type { SocketStatus } from '../../hooks/useSocket';
import { vi } from '../../i18n/vi';

const COLOR: Record<SocketStatus, string> = {
  connecting: 'bg-amber-400',
  connected: 'bg-green-500',
  reconnecting: 'bg-amber-400',
  disconnected: 'bg-stone-400',
  error: 'bg-red-500',
};

export function ConnectionStatus({ className = '' }: { className?: string }) {
  const { status, latency, error } = useSocket();
  return (
    <div className={`flex items-center gap-2 text-sm text-stone-600 ${className}`}>
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOR[status]}`} />
      <span>
        {vi.connection[status]}
        {status === 'connected' && latency !== null && ` · ${latency} ms`}
        {error && status !== 'connected' && ` (${error})`}
      </span>
    </div>
  );
}
