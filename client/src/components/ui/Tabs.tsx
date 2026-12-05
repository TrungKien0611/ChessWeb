interface Props<T extends string> {
  tabs: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}

export function Tabs<T extends string>({ tabs, value, onChange }: Props<T>) {
  return (
    <div className="flex border-b border-stone-200">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={`-mb-px border-b-2 px-5 py-3 text-sm font-semibold uppercase tracking-[0.14em] ${
            value === t.value ? 'border-stone-900 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
