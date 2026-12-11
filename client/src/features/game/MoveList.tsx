import { useEffect, useRef } from 'react';
import { vi } from '../../i18n/vi';
import type { MoveInfo } from '../../types/game';

export function MoveList({ moves }: { moves: MoveInfo[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [moves.length]);

  // Ghép theo cặp: ply lẻ là Trắng, ply chẵn là Đen
  const rows: { n: number; white?: string; black?: string }[] = [];
  for (const m of moves) {
    const n = Math.ceil(m.ply / 2);
    if (!rows[n - 1]) rows[n - 1] = { n };
    rows[n - 1][m.ply % 2 === 1 ? 'white' : 'black'] = m.san;
  }

  return (
    <div ref={box} className="h-64 overflow-y-auto rounded-lg border border-stone-200 bg-white p-2 text-sm lg:h-80">
      {moves.length === 0 ? (
        <p className="p-2 text-stone-500">{vi.game.noMoves}</p>
      ) : (
        <ol>
          {rows.filter(Boolean).map((r) => (
            <li key={r.n} className="grid grid-cols-[2rem_1fr_1fr] gap-2 rounded px-2 py-1 odd:bg-stone-50">
              <span className="text-stone-400">{r.n}.</span>
              <span className="font-medium text-stone-900">{r.white}</span>
              <span className="font-medium text-stone-900">{r.black ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
