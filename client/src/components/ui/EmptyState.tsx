import type { LucideIcon } from 'lucide-react';

export function EmptyState({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-stone-300 bg-paper px-6 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-moss/10 text-moss">
        <Icon size={26} />
      </span>
      <h2 className="mt-4 font-serif text-2xl font-medium text-stone-900">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-stone-600">{description}</p>
    </div>
  );
}
