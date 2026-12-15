import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { vi } from '../../i18n/vi';
import type { Color } from '../../types/game';
import type { GameOver } from './useGame';

/** Chuỗi kết quả và lý do theo góc nhìn của mình. */
export function resultTexts(over: GameOver, me: Color) {
  const t = vi.game;
  const outcome = over.winner === null ? 'draw' : over.winner === me ? 'win' : 'lose';
  if (over.reason === 'cancelled') return { outcome, title: t.cancelled.title, reason: t.cancelled.reason };
  const title = outcome === 'win' ? t.youWin : outcome === 'lose' ? t.youLose : t.draw;
  const special = outcome === 'win' ? t.over.reasonWin : outcome === 'lose' ? t.over.reasonLose : {};
  const reason = special[over.reason] ?? vi.common.endReasons[over.reason] ?? over.reason;
  return { outcome, title, reason };
}

/** Thay đổi Elo của mình ("1200 → 1216 (+16)"), hoặc "Ván không xếp hạng". */
export function EloLine({ over, me, rated, vsEngine = false, className = '' }: { over: GameOver; me: Color; rated: boolean; vsEngine?: boolean; className?: string }) {
  const o = vi.game.over;
  if (over.reason === 'cancelled') return null;
  if (vsEngine) return <p className={`text-stone-500 ${className}`}>{o.engineUnrated}</p>;
  if (!rated) return <p className={`text-stone-500 ${className}`}>{o.unrated}</p>;
  const mine = over.elo?.[me];
  if (!mine) return null;
  const tone = mine.delta > 0 ? 'text-emerald-600' : mine.delta < 0 ? 'text-red-600' : 'text-stone-600';
  return <p className={`font-semibold ${tone} ${className}`}>{o.elo(mine.before, mine.after, mine.delta)}</p>;
}

interface Props {
  gameId: number;
  over: GameOver;
  me: Color;
  rated: boolean;
  vsEngine?: boolean;
  onBack: () => void;
  onClose: () => void; // đóng hộp thoại để xem lại bàn cờ
}

export function GameOverDialog({ gameId, over, me, rated, vsEngine, onBack, onClose }: Props) {
  const { outcome, title, reason } = resultTexts(over, me);
  const tone = outcome === 'win' ? 'text-moss' : outcome === 'lose' ? 'text-red-700' : 'text-stone-700';
  return (
    <Modal title={vi.game.result.title} onClose={onClose}>
      <p className={`font-serif text-3xl font-medium ${tone}`}>{title}</p>
      <p className="mt-1 text-stone-600">{reason}</p>
      <EloLine over={over} me={me} rated={rated} vsEngine={vsEngine} className="mt-2 text-lg" />
      <div className="mt-6 flex flex-col gap-2">
        <Button onClick={onBack}>{vi.game.backToMatchmaking}</Button>
        <Link to={`/app/games/${gameId}/replay`}>
          <Button variant="outline" className="w-full">
            {vi.game.over.review}
          </Button>
        </Link>
        {over.reason !== 'cancelled' && (
          <Link to={`/app/games/${gameId}/analysis`}>
            <Button variant="outline" className="w-full">
              {vi.game.over.analysis}
            </Button>
          </Link>
        )}
        <Button variant="ghost" onClick={onClose}>
          {vi.game.over.close}
        </Button>
      </div>
    </Modal>
  );
}
