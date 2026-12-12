import { useEffect, useRef } from 'react';
import { vi } from '../../i18n/vi';
import type { MoveInfo } from '../../types/game';

export function MoveList({ moves }: { moves: MoveInfo[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [moves.length]);

  // Nước mới nhất được tô đậm
  const latest = moves[moves.length - 1]?.ply;
  const cell = (ply: number) => `rounded px-1 font-medium ${ply === latest ? 'bg-moss text-white' : 'text-stone-900'}`;

  // Ghép theo cặp: ply lẻ là Trắng, ply chẵn là Đen
  const rows: { n: number; white?: string; black?: string }[] = [];
  for (const m of moves) {
    const n = Math.ceil(m.ply / 2);
    if (!rows[n - 1]) rows[n - 1] = { n };
    rows[n - 1][m.ply % 2 === 1 ? 'white' : 'black'] = m.san;
  }

  return (
    <div ref={box} className="h-48 overflow-y-auto rounded-lg border border-stone-200 bg-white p-2 text-sm lg:h-64">
      {moves.length === 0 ? (
        <p className="p-2 text-stone-500">{vi.game.noMoves}</p>
      ) : (
        <ol>
          {rows.filter(Boolean).map((r) => (
            <li key={r.n} className="grid grid-cols-[2rem_1fr_1fr] gap-2 rounded px-2 py-1 odd:bg-stone-50">
              <span className="text-stone-400">{r.n}.</span>
              <span className={cell(r.n * 2 - 1)}>{r.white}</span>
              <span className={cell(r.n * 2)}>{r.black ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
