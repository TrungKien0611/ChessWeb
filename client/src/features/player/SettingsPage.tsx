import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { Toggle } from '../../components/ui/Toggle';
import { vi } from '../../i18n/vi';

export default function SettingsPage() {
  const [values, setValues] = useState<Record<string, boolean>>({ sound: true, hints: true, coords: true });
  return (
    <>
      <PageHeader title={vi.settings.title} description={vi.settings.subtitle} />
      <Card className="divide-y divide-stone-100 !p-0">
        {vi.settings.items.map((item) => (
          <div key={item.key} className="flex items-center justify-between gap-4 px-6 py-4">
            <div>
              <p className="text-sm font-semibold text-stone-900">{item.label}</p>
              <p className="text-xs text-stone-500">{item.desc}</p>
            </div>
            <Toggle label={item.label} checked={values[item.key]} onChange={(v) => setValues((s) => ({ ...s, [item.key]: v }))} />
          </div>
        ))}
      </Card>
    </>
  );
}
