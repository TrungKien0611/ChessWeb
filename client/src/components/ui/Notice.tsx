export function Notice({ children }: { children: string }) {
  return <p className="mb-4 rounded-lg bg-moss/10 px-4 py-2.5 text-sm font-medium text-moss">{children}</p>;
}
