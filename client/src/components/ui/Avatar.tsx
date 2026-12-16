// Bảng màu cố định hài hòa với tông rêu (moss) của giao diện
const PALETTE = ['#334d3b', '#5a7a4f', '#7a6a3a', '#8a5a44', '#4a6b78', '#5b5a7c', '#7b4f63', '#3f6b63'];

export const avatarColor = (name: string) => {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};

export function Avatar({ name, size = 36, className = '' }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold uppercase text-white ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.42, backgroundColor: avatarColor(name) }}
    >
      {name.charAt(0)}
    </span>
  );
}
