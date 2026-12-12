import { Check, Copy, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { OptionGroup } from '../../../components/ui/OptionGroup';
import { gameStore, useWaitingRoom } from '../../game/gameStore';
import { useSocket } from '../../../hooks/useSocket';
import { vi } from '../../../i18n/vi';
import { ackErrorMessage, cancelWaitingRoom, createRoom, joinRoom } from '../../../socket/gameApi';
import type { Color, TimeControl } from '../../../types/game';

const colorOptions = (['random', 'white', 'black'] as const).map((c) => ({ value: c, label: vi.common.colors[c] }));
const ERROR_BOX = 'mt-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700';

export function PrivateRoomPanel() {
  const t = vi.matchmaking;
  const { socket } = useSocket();
  const waiting = useWaitingRoom();
  const [time, setTime] = useState<TimeControl>('5+0');
  const [color, setColor] = useState<Color | 'random'>('random');
  const [rated, setRated] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | 'cancel' | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const create = async () => {
    setBusy('create');
    setCreateError(null);
    const ack = await createRoom(socket, { timeControl: time, color, rated });
    if (ack.ok && ack.data) gameStore.setWaiting(ack.data);
    else if (!ack.ok) setCreateError(ackErrorMessage(ack.error, t.errors, vi.errors.generic));
    setBusy(null);
  };

  const join = async () => {
    setBusy('join');
    setJoinError(null);
    const ack = await joinRoom(socket, { code });
    // Thành công: game:start sẽ tự chuyển sang trang ván (GameStartRedirect)
    if (!ack.ok) setJoinError(ackErrorMessage(ack.error, t.errors, vi.errors.generic));
    setBusy(null);
  };

  const cancel = async () => {
    setBusy('cancel');
    const ack = await cancelWaitingRoom(socket);
    if (ack.ok || ack.error.code === 'NOT_FOUND') gameStore.setWaiting(null);
    setBusy(null);
  };

  const copy = async () => {
    if (!waiting) return;
    try {
      await navigator.clipboard.writeText(waiting.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // trình duyệt chặn clipboard: người dùng tự chép mã đang hiển thị
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        {waiting ? (
          <div className="flex flex-col items-center py-4 text-center">
            <h2 className="font-serif text-xl font-medium text-stone-900">{t.room.waitingTitle}</h2>
            <p className="mt-1 text-sm text-stone-600">{t.room.waitingDesc}</p>
            <p className="my-6 select-all font-mono text-5xl font-semibold tracking-[0.3em] text-moss sm:text-6xl">{waiting.code}</p>
            <Button variant="outline" onClick={copy}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? t.room.copied : t.room.copy}
            </Button>
            <p className="mt-6 flex items-center gap-2 text-sm text-stone-600">
              <Loader2 size={16} className="animate-spin" />
              {t.room.waiting}
            </p>
            <Button variant="danger" className="mt-4" onClick={cancel} disabled={busy === 'cancel'}>
              {busy === 'cancel' ? t.room.cancelling : t.room.cancel}
            </Button>
          </div>
        ) : (
          <>
            <h2 className="font-serif text-xl font-medium text-stone-900">{t.room.createTitle}</h2>
            <p className="mb-5 mt-1 text-sm text-stone-600">{t.room.createDesc}</p>
            <p className="mb-2 text-sm font-semibold text-stone-900">{t.timeControl}</p>
            <OptionGroup options={vi.common.timeControls} value={time} onChange={(v) => setTime(v as TimeControl)} />
            <p className="mb-2 mt-5 text-sm font-semibold text-stone-900">{t.color}</p>
            <OptionGroup options={colorOptions} value={color} onChange={setColor} />
            <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm text-stone-900">
              <input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} className="h-4 w-4 rounded border-stone-300 accent-moss" />
              {t.room.rated}
            </label>
            <Button className="mt-6" onClick={create} disabled={busy !== null}>
              {busy === 'create' ? t.room.creating : t.room.create}
            </Button>
            {createError && <p className={ERROR_BOX}>{createError}</p>}
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-serif text-xl font-medium text-stone-900">{t.room.joinTitle}</h2>
        <p className="mb-5 mt-1 text-sm text-stone-600">{t.room.joinDesc}</p>
        <label htmlFor="room-code" className="mb-2 block text-sm font-semibold text-stone-900">
          {t.room.code}
        </label>
        <input
          id="room-code"
          value={code}
          maxLength={6}
          placeholder={t.room.codePlaceholder}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
            setJoinError(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && busy === null && join()}
          className="h-12 w-full rounded-lg border border-stone-300 bg-white px-4 font-mono text-lg uppercase tracking-[0.3em] text-stone-900 outline-none placeholder:text-sm placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400 focus:border-moss focus:ring-1 focus:ring-moss"
        />
        <Button className="mt-4 w-full" disabled={code.length !== 6 || busy !== null} onClick={join}>
          {busy === 'join' ? t.room.joining : t.room.join}
        </Button>
        {joinError && <p className={ERROR_BOX}>{joinError}</p>}
      </Card>
    </div>
  );
}
