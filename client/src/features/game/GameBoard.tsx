import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { Chessboard, defaultPieces } from 'react-chessboard';
import type { PieceRenderObject } from 'react-chessboard';
import { Modal } from '../../components/ui/Modal';
import { vi } from '../../i18n/vi';
import type { Color, PromotionPiece } from '../../types/game';

// Cùng bảng màu quân và ô với bàn cờ ở trang đăng nhập
const PIECES: PieceRenderObject = Object.fromEntries(
  Object.entries(defaultPieces).map(([key, render]) => [key, (props) => render({ ...props, fill: key[0] === 'w' ? '#f7f4ea' : '#2f3531' })]),
);

const LAST_MOVE: CSSProperties = { backgroundColor: 'rgba(232, 229, 181, 0.55)' };
const SELECTED: CSSProperties = { backgroundColor: 'rgba(232, 229, 181, 0.85)' };
const DOT: CSSProperties = { backgroundImage: 'radial-gradient(circle, rgba(51,77,59,0.5) 22%, transparent 24%)' };
const RING: CSSProperties = { backgroundImage: 'radial-gradient(circle, transparent 58%, rgba(51,77,59,0.5) 60%)' };

const PROMOTION_PIECES: PromotionPiece[] = ['q', 'r', 'b', 'n'];

interface Props {
  fen: string; // thế cờ cần vẽ (đã gồm nước lạc quan)
  color: Color; // màu của mình, cũng là hướng nhìn bàn cờ
  canMove: boolean;
  lastMove: { from: string; to: string } | null;
  onMove: (from: string, to: string, promotion?: PromotionPiece) => void;
}

export function GameBoard({ fen, color, canMove, lastMove, onMove }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const mine = color === 'white' ? 'w' : 'b';
  const chess = useMemo(() => new Chess(fen), [fen]); // chỉ để hiển thị gợi ý; server mới quyết định

  const legalFrom = (square: string) => (canMove ? chess.moves({ square: square as Square, verbose: true }) : []);
  const targets = selected ? legalFrom(selected) : [];

  // Trả về true nếu nước đi được gửi đi (hoặc đang chờ chọn quân phong cấp)
  const tryMove = (from: string, to: string): boolean => {
    setSelected(null);
    const candidates = legalFrom(from).filter((m) => m.to === to);
    if (candidates.length === 0) return false;
    if (candidates.some((m) => m.promotion)) {
      setPromo({ from, to });
      return false; // quân quay về chỗ cũ cho tới khi chọn xong
    }
    onMove(from, to);
    return true;
  };

  const squareStyles: Record<string, CSSProperties> = {};
  if (lastMove) {
    squareStyles[lastMove.from] = LAST_MOVE;
    squareStyles[lastMove.to] = LAST_MOVE;
  }
  if (selected) squareStyles[selected] = SELECTED;
  for (const m of targets) squareStyles[m.to] = { ...squareStyles[m.to], ...(chess.get(m.to as Square) || m.flags.includes('e') ? RING : DOT) };

  const choose = (piece: PromotionPiece) => {
    if (promo) onMove(promo.from, promo.to, piece);
    setPromo(null);
  };

  return (
    <>
      <div className="aspect-square w-full select-none">
        <Chessboard
          options={{
            id: 'game-board',
            position: fen,
            boardOrientation: color,
            pieces: PIECES,
            allowDrawingArrows: false,
            animationDurationInMs: 150,
            darkSquareStyle: { backgroundColor: '#5c7458' },
            lightSquareStyle: { backgroundColor: '#eceee3' },
            squareStyles,
            canDragPiece: ({ piece }) => canMove && piece.pieceType[0] === mine,
            onPieceDrag: ({ square }) => {
              if (square) setSelected(square);
            },
            onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
            onSquareClick: ({ square, piece }) => {
              if (!canMove) return;
              if (selected && selected !== square && targets.some((m) => m.to === square)) {
                tryMove(selected, square);
              } else if (piece && piece.pieceType[0] === mine) {
                setSelected(selected === square ? null : square);
              } else {
                setSelected(null);
              }
            },
          }}
        />
      </div>

      {promo && (
        <Modal title={vi.game.promotion.title} onClose={() => setPromo(null)}>
          <div className="grid grid-cols-4 gap-3">
            {PROMOTION_PIECES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => choose(p)}
                className="flex aspect-square flex-col items-center justify-center rounded-xl border border-stone-300 bg-[#5c7458] p-1 transition hover:border-moss hover:ring-1 hover:ring-moss"
              >
                <span className="h-3/4 w-3/4">{PIECES[`${mine}${p.toUpperCase()}`]()}</span>
                <span className="text-[11px] font-semibold text-white">{vi.game.promotion.pieces[p]}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
