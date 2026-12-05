interface Props<T extends string> {
  options: readonly { value: T; label: string; description?: string }[];
  value: T;
  onChange: (v: T) => void;
}

export function OptionGroup<T extends string>({ options, value, onChange }: Props<T>) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-xl border p-4 text-left transition ${
            value === o.value ? 'border-moss bg-moss/5 ring-1 ring-moss' : 'border-stone-300 bg-white hover:border-stone-400'
          }`}
        >
          <p className="font-semibold text-stone-900">{o.label}</p>
          {o.description && <p className="mt-0.5 text-xs text-stone-500">{o.description}</p>}
        </button>
      ))}
    </div>
  );
}
