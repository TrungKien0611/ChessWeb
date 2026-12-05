import { defaultPieces } from 'react-chessboard';

export function BrandMark({ className = 'bg-moss' }: { className?: string }) {
  return (
    <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${className}`}>
      <div className="h-7 w-7">{defaultPieces.wN()}</div>
    </div>
  );
}
