import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { OptionGroup } from '../../../components/ui/OptionGroup';
import { vi } from '../../../i18n/vi';

const colorOptions = (['random', 'white', 'black'] as const).map((c) => ({ value: c, label: vi.common.colors[c] }));

export function EngineMatchPanel() {
  const t = vi.matchmaking;
  const [level, setLevel] = useState('MEDIUM');
  const [color, setColor] = useState<'random' | 'white' | 'black'>('random');
  const [time, setTime] = useState('10+0');
  return (
    <Card>
      <h2 className="font-serif text-xl font-medium text-stone-900">{t.engine.title}</h2>
      <p className="mb-5 mt-1 text-sm text-stone-600">{t.engine.desc}</p>
      <p className="mb-2 text-sm font-semibold text-stone-900">{t.engine.level}</p>
      <OptionGroup options={t.engine.levels} value={level} onChange={setLevel} />
      <p className="mb-2 mt-5 text-sm font-semibold text-stone-900">{t.color}</p>
      <OptionGroup options={colorOptions} value={color} onChange={setColor} />
      <p className="mb-2 mt-5 text-sm font-semibold text-stone-900">{t.timeControl}</p>
      <OptionGroup options={vi.common.timeControls} value={time} onChange={setTime} />
      <Button className="mt-6">{t.engine.start}</Button>
    </Card>
  );
}
