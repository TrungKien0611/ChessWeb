import type { LucideIcon } from 'lucide-react';

interface Props {
  label: string;
  value: string | number;
  hint?: string;
  hintTone?: 'up' | 'down' | 'muted';
  icon: LucideIcon;
}

const hintColor = { up: 'text-emerald-600', down: 'text-red-600', muted: 'text-stone-500' };

export function StatCard({ label, value, hint, hintTone = 'muted', icon: Icon }: Props) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-paper p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-stone-600">{label}</p>
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-moss/10 text-moss">
          <Icon size={18} />
        </span>
      </div>
      <p className="mt-3 font-serif text-4xl font-medium tracking-tight text-stone-900">{value}</p>
      {hint && <p className={`mt-1 text-xs font-medium ${hintColor[hintTone]}`}>{hint}</p>}
    </div>
  );
}
