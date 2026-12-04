import { Chessboard, defaultPieces } from 'react-chessboard';
import type { PieceRenderObject } from 'react-chessboard';

const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
// Đổi màu thân quân: trắng ngà, đen xám than (nét viền giữ nguyên)
const PIECES: PieceRenderObject = Object.fromEntries(
  Object.entries(defaultPieces).map(([key, render]) => [
    key,
    (props) => render({ ...props, fill: key[0] === 'w' ? '#f7f4ea' : '#2f3531' }),
  ]),
);

const FILES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const Files = () => (
  <div className="grid grid-cols-8 items-center text-center">
    {FILES.map((f) => (
      <span key={f}>{f}</span>
    ))}
  </div>
);

const Ranks = () => (
  <div className="grid grid-rows-8 items-center justify-center">
    {RANKS.map((r) => (
      <span key={r}>{r}</span>
    ))}
  </div>
);

export function AuthBoard() {
  return (
    <div className="pointer-events-none grid w-[82%] max-w-[640px] select-none grid-cols-[1.75rem_1fr_1.75rem] grid-rows-[1.75rem_auto_1.75rem] border border-white/20 bg-black/10 p-1 text-[11px] font-bold tracking-wide text-[#e8e5b5]">
      <div />
      <Files />
      <div />
      <Ranks />
      <div className="aspect-square w-full">
        <Chessboard
          options={{
            id: 'auth-board',
            position: FEN,
            pieces: PIECES,
            allowDragging: false,
            allowDrawingArrows: false,
            showNotation: false,
            showAnimations: false,
            darkSquareStyle: { backgroundColor: '#5c7458' },
            lightSquareStyle: { backgroundColor: '#eceee3' },
          }}
        />
      </div>
      <Ranks />
      <div />
      <Files />
      <div />
    </div>
  );
}