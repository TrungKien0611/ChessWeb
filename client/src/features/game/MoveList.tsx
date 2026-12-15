import { useEffect, useRef } from 'react';
import { vi } from '../../i18n/vi';
import type { MoveInfo } from '../../types/game';

interface Props {
  moves: MoveInfo[];
  activePly?: number; // có thì tô nước này thay vì nước mới nhất (trang xem lại)
  onSelect?: (ply: number) => void; // có thì bấm vào nước để nhảy tới
  marks?: Record<number, string>; // ply -> lớp màu chữ (trang phân tích: nước sai...)
  className?: string;
}

export function MoveList({ moves, activePly, onSelect, marks, className = 'h-40' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = box.current?.querySelector('[data-ply][data-active]');
    if (activePly !== undefined && active) active.scrollIntoView({ block: 'nearest' });
    else if (activePly === undefined) box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [moves.length, activePly]);

  // Nước mới nhất được tô đậm
  const latest = activePly ?? moves[moves.length - 1]?.ply;
  const cell = (ply: number, san?: string) => {
    const cls = `rounded px-1 text-left font-medium ${ply === latest ? 'bg-moss text-white' : (marks?.[ply] ?? 'text-stone-900')}`;
    if (!onSelect || !san) return <span className={cls}>{san}</span>;
    return (
      <button type="button" data-ply={ply} data-active={ply === latest ? '' : undefined} onClick={() => onSelect(ply)} className={`${cls} ${ply === latest ? '' : 'hover:bg-stone-200'}`}>
        {san}
      </button>
    );
  };

  // Ghép theo cặp: ply lẻ là Trắng, ply chẵn là Đen
  const rows: { n: number; white?: string; black?: string }[] = [];
  for (const m of moves) {
    const n = Math.ceil(m.ply / 2);
    if (!rows[n - 1]) rows[n - 1] = { n };
    rows[n - 1][m.ply % 2 === 1 ? 'white' : 'black'] = m.san;
  }

  return (
    <div ref={box} className={`${className} overflow-y-auto rounded-lg border border-stone-200 bg-white p-2 text-sm`}>
      {moves.length === 0 ? (
        <p className="p-2 text-stone-500">{vi.game.noMoves}</p>
      ) : (
        <ol>
          {rows.filter(Boolean).map((r) => (
            <li key={r.n} className="grid grid-cols-[2rem_1fr_1fr] gap-2 rounded px-2 py-1 odd:bg-stone-50">
              <span className="text-stone-400">{r.n}.</span>
              {cell(r.n * 2 - 1, r.white)}
              {cell(r.n * 2, r.black)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
