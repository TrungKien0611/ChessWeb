import { Cpu } from 'lucide-react';
import type { GameListItem } from '../../api/games';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { vi } from '../../i18n/vi';

/** Tên đối thủ trong danh sách ván: máy có biểu tượng chip và nhãn "Đấu máy", không có liên kết hồ sơ. */
export function OpponentCell({ game, size = 28 }: { game: Pick<GameListItem, 'opponent' | 'mode'>; size?: number }) {
  const bot = game.opponent?.isBot || game.mode === 'PVE';
  return (
    <span className="flex items-center gap-2 font-medium">
      {bot ? (
        <span className="flex shrink-0 items-center justify-center rounded-full bg-stone-200 text-stone-600" style={{ width: size, height: size }}>
          <Cpu size={size * 0.55} />
        </span>
      ) : (
        <Avatar name={game.opponent?.username ?? '?'} size={size} />
      )}
      {game.opponent?.username ?? '—'}
      {bot && <Badge tone="blue">{vi.history.engineBadge}</Badge>}
    </span>
  );
}
