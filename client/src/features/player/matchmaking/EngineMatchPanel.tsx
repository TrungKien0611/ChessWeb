import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { OptionGroup } from '../../../components/ui/OptionGroup';
import { useSocket } from '../../../hooks/useSocket';
import { vi } from '../../../i18n/vi';
import { ackErrorMessage, startEngineGame } from '../../../socket/gameApi';
import type { Color, EngineLevel, TimeControl } from '../../../types/game';

const colorOptions = (['random', 'white', 'black'] as const).map((c) => ({ value: c, label: vi.common.colors[c] }));

export function EngineMatchPanel() {
  const t = vi.matchmaking;
  const { socket } = useSocket();
  const [level, setLevel] = useState<EngineLevel>('medium');
  const [color, setColor] = useState<Color | 'random'>('random');
  const [time, setTime] = useState<TimeControl>('10+0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setError(null);
    const ack = await startEngineGame(socket, { level, color, timeControl: time });
    // Thành công: game:start sẽ tự chuyển sang trang ván (GameStartRedirect)
    if (!ack.ok) setError(ackErrorMessage(ack.error, t.errors, vi.errors.generic));
    setBusy(false);
  };

  return (
    <Card>
      <h2 className="font-serif text-xl font-medium text-stone-900">{t.engine.title}</h2>
      <p className="mb-5 mt-1 text-sm text-stone-600">{t.engine.desc}</p>
      <p className="mb-2 text-sm font-semibold text-stone-900">{t.engine.level}</p>
      <OptionGroup options={t.engine.levels} value={level} onChange={(v) => setLevel(v as EngineLevel)} />
      <p className="mb-2 mt-5 text-sm font-semibold text-stone-900">{t.color}</p>
      <OptionGroup options={colorOptions} value={color} onChange={setColor} />
      <p className="mb-2 mt-5 text-sm font-semibold text-stone-900">{t.timeControl}</p>
      <OptionGroup options={vi.common.timeControls} value={time} onChange={(v) => setTime(v as TimeControl)} />
      <Button className="mt-6" onClick={start} disabled={busy}>
        {busy ? t.engine.starting : t.engine.start}
      </Button>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{error}</p>}
    </Card>
  );
}
