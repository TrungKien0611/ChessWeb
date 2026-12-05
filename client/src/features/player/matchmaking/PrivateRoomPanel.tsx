import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { OptionGroup } from '../../../components/ui/OptionGroup';
import { vi } from '../../../i18n/vi';

const colorOptions = (['random', 'white', 'black'] as const).map((c) => ({ value: c, label: vi.common.colors[c] }));

export function PrivateRoomPanel() {
  const t = vi.matchmaking;
  const [time, setTime] = useState('5+0');
  const [color, setColor] = useState<'random' | 'white' | 'black'>('random');
  const [rated, setRated] = useState(false);
  const [code, setCode] = useState('');

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <h2 className="font-serif text-xl font-medium text-stone-900">{t.room.createTitle}</h2>
        <p className="mb-5 mt-1 text-sm text-stone-600">{t.room.createDesc}</p>
        <p className="mb-2 text-sm font-semibold text-stone-900">{t.timeControl}</p>
        <OptionGroup options={vi.common.timeControls} value={time} onChange={setTime} />
        <p className="mb-2 mt-5 text-sm font-semibold text-stone-900">{t.color}</p>
        <OptionGroup options={colorOptions} value={color} onChange={setColor} />
        <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm text-stone-900">
          <input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} className="h-4 w-4 rounded border-stone-300 accent-moss" />
          {t.room.rated}
        </label>
        <Button className="mt-6">{t.room.create}</Button>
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
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          className="h-12 w-full rounded-lg border border-stone-300 bg-white px-4 font-mono text-lg uppercase tracking-[0.3em] text-stone-900 outline-none placeholder:text-sm placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400 focus:border-moss focus:ring-1 focus:ring-moss"
        />
        <Button className="mt-4 w-full" disabled={code.length !== 6}>
          {t.room.join}
        </Button>
      </Card>
    </div>
  );
}
