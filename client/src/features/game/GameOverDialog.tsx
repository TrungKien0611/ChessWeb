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
  const title = outcome === 'win' ? t.youWin : outcome === 'lose' ? t.youLose : t.draw;
  const special = outcome === 'win' ? t.over.reasonWin : outcome === 'lose' ? t.over.reasonLose : {};
  const reason = special[over.reason] ?? vi.common.endReasons[over.reason] ?? over.reason;
  return { outcome, title, reason };
}

interface Props {
  gameId: number;
  over: GameOver;
  me: Color;
  onBack: () => void;
  onClose: () => void; // đóng hộp thoại để xem lại bàn cờ
}

export function GameOverDialog({ gameId, over, me, onBack, onClose }: Props) {
  const { outcome, title, reason } = resultTexts(over, me);
  const tone = outcome === 'win' ? 'text-moss' : outcome === 'lose' ? 'text-red-700' : 'text-stone-700';
  return (
    <Modal title={vi.game.result.title} onClose={onClose}>
      <p className={`font-serif text-3xl font-medium ${tone}`}>{title}</p>
      <p className="mt-1 text-stone-600">{reason}</p>
      <div className="mt-6 flex flex-col gap-2">
        <Button onClick={onBack}>{vi.game.backToMatchmaking}</Button>
        <Link to={`/app/games/${gameId}/replay`}>
          <Button variant="outline" className="w-full">
            {vi.game.over.review}
          </Button>
        </Link>
        <Button variant="ghost" onClick={onClose}>
          {vi.game.over.close}
        </Button>
      </div>
    </Modal>
  );
}
