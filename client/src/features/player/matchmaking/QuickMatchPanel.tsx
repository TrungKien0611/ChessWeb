import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { OptionGroup } from '../../../components/ui/OptionGroup';
import { vi } from '../../../i18n/vi';

export function QuickMatchPanel() {
  const t = vi.matchmaking;
  const [time, setTime] = useState('5+0');
  const [searching, setSearching] = useState(false);
  return (
    <Card>
      <h2 className="font-serif text-xl font-medium text-stone-900">{t.quick.title}</h2>
      <p className="mb-5 mt-1 text-sm text-stone-600">{t.quick.desc}</p>
      <p className="mb-2 text-sm font-semibold text-stone-900">{t.timeControl}</p>
      <OptionGroup options={vi.common.timeControls} value={time} onChange={setTime} />
      <div className="mt-6 flex items-center gap-3">
        {searching ? (
          <>
            <Button variant="outline" onClick={() => setSearching(false)}>
              {t.quick.cancel}
            </Button>
            <span className="flex items-center gap-2 text-sm text-stone-600">
              <Loader2 size={16} className="animate-spin" />
              {t.quick.searching}
            </span>
          </>
        ) : (
          <Button onClick={() => setSearching(true)}>{t.quick.find}</Button>
        )}
      </div>
    </Card>
  );
}
