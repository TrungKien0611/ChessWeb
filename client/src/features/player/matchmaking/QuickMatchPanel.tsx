import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { OptionGroup } from '../../../components/ui/OptionGroup';
import { useSocket } from '../../../hooks/useSocket';
import { vi } from '../../../i18n/vi';
import { ackErrorMessage, joinQueue, leaveQueue, onQueueLeft, onQueueWaiting, onSocketDisconnect } from '../../../socket/gameApi';
import type { TimeControl } from '../../../types/game';

const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

export function QuickMatchPanel() {
  const t = vi.matchmaking;
  const { socket } = useSocket();
  const [time, setTime] = useState<TimeControl>('5+0');
  const [startedAt, setStartedAt] = useState<number | null>(null); // đang tìm đối thủ khi khác null
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const searching = startedAt !== null;
  const searchingRef = useRef(false);
  searchingRef.current = searching;

  // Trạng thái hàng chờ do server quyết định (kể cả khi bấm từ tab khác của cùng tài khoản)
  useEffect(() => {
    if (!socket) return;
    const offWaiting = onQueueWaiting(socket, () => {
      setStartedAt((s) => s ?? Date.now());
      setMessage(null);
    });
    const offLeft = onQueueLeft(socket, (p) => {
      setStartedAt(null);
      if (p.reason === 'error') setMessage(t.quick.lostQueue);
    });
    const offDisconnect = onSocketDisconnect(socket, () => setStartedAt(null)); // mất kết nối thì server đã bỏ mình khỏi hàng chờ
    // Rời trang (hoặc chuyển tab) khi đang tìm thì tự hủy tìm; ghép được thì game:start đã chuyển sang trang ván
    return () => {
      offWaiting();
      offLeft();
      offDisconnect();
      if (searchingRef.current) void leaveQueue(socket);
    };
  }, [socket, t.quick.lostQueue]);

  useEffect(() => {
    if (!searching) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [searching]);

  const find = async () => {
    setBusy(true);
    setMessage(null);
    const ack = await joinQueue(socket, time);
    if (!ack.ok) setMessage(ackErrorMessage(ack.error, t.errors, vi.errors.generic));
    else if (!ack.data?.matched) setStartedAt((s) => s ?? Date.now()); // matched: game:start sẽ chuyển trang
    setBusy(false);
  };

  const cancel = async () => {
    setBusy(true);
    const ack = await leaveQueue(socket);
    if (ack.ok) setStartedAt(null);
    else setMessage(ackErrorMessage(ack.error, t.errors, vi.errors.generic));
    setBusy(false);
  };

  return (
    <Card>
      <h2 className="font-serif text-xl font-medium text-stone-900">{t.quick.title}</h2>
      <p className="mb-5 mt-1 text-sm text-stone-600">{t.quick.desc}</p>
      <p className="mb-2 text-sm font-semibold text-stone-900">{t.timeControl}</p>
      <OptionGroup options={vi.common.timeControls} value={time} onChange={(v) => !searching && setTime(v as TimeControl)} />
      <div className="mt-6 flex items-center gap-3">
        {searching ? (
          <>
            <Button variant="outline" onClick={cancel} disabled={busy}>
              {t.quick.cancel}
            </Button>
            <span className="flex items-center gap-2 text-sm text-stone-600">
              <Loader2 size={16} className="animate-spin" />
              {t.quick.searching}
              <span className="font-mono font-semibold tabular-nums text-stone-900">{mmss(Math.max(0, Math.floor((now - startedAt) / 1000)))}</span>
            </span>
          </>
        ) : (
          <Button onClick={find} disabled={busy}>
            {t.quick.find}
          </Button>
        )}
      </div>
      {message && <p className="mt-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{message}</p>}
    </Card>
  );
}
