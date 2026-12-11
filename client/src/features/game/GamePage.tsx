import { SearchX } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConnectionStatus } from '../../components/ui/ConnectionStatus';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { vi } from '../../i18n/vi';
import type { Color, PublicPlayer } from '../../types/game';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';
import { useGame } from './useGame';

const MATCHMAKING = '/app/matchmaking';

function GameNotFound() {
  return (
    <div className="flex flex-col items-center gap-5">
      <EmptyState icon={SearchX} title={vi.game.notFound.title} description={vi.game.notFound.desc} />
      <Link to={MATCHMAKING}>
        <Button>{vi.game.backToMatchmaking}</Button>
      </Link>
    </div>
  );
}

function PlayerBar({ player, color, active }: { player: PublicPlayer | null; color: Color; active: boolean }) {
  return (
    <div className={`flex items-center justify-between rounded-lg border px-4 py-2 ${active ? 'border-moss bg-moss/5' : 'border-stone-200 bg-paper'}`}>
      <div className="flex items-center gap-3">
        <span className={`h-4 w-4 rounded-full border border-stone-400 ${color === 'white' ? 'bg-[#f7f4ea]' : 'bg-[#2f3531]'}`} />
        <span className="font-semibold text-stone-900">{player?.username ?? '—'}</span>
        <span className="text-sm text-stone-500">
          {vi.layout.elo} {player?.elo ?? '—'}
        </span>
      </div>
      {active && <Badge tone="green">{vi.game.turn}</Badge>}
    </div>
  );
}

function GameScreen({ gameId }: { gameId: number }) {
  const t = vi.game;
  const navigate = useNavigate();
  const { view, pending, error, myTurn, submitMove } = useGame(gameId);

  const last = view?.moves[view.moves.length - 1];
  const lastMove = pending ?? (last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null);

  const resultText = useMemo(() => {
    if (!view?.over) return '';
    const { reason, winner } = view.over;
    const why = vi.common.endReasons[reason] ?? reason;
    if (!winner) return `${t.draw} · ${why}`;
    return `${winner === view.start.color ? t.youWin : t.youLose} · ${why}`;
  }, [view, t]);

  if (!view) return <GameNotFound />;

  const me = view.start.color;
  const opp: Color = me === 'white' ? 'black' : 'white';
  const turnColor: Color = view.turn === 'w' ? 'white' : 'black';
  const playing = !view.over;

  return (
    <>
      <PageHeader
        title={t.title}
        description={`${vi.common.timeControls.find((c) => c.value === view.start.timeControl)?.label ?? view.start.timeControl} · ${view.start.rated ? t.rated : t.unrated}`}
        actions={<ConnectionStatus className="sm:hidden" />}
      />
      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Bàn cờ co theo chiều cao màn hình để thấy đủ hai thanh người chơi */}
        <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[min(640px,max(360px,calc(100dvh-21rem)))]">
          <PlayerBar player={view.start.players[opp]} color={opp} active={playing && turnColor === opp} />
          <GameBoard fen={pending?.fen ?? view.fen} color={me} canMove={myTurn} lastMove={lastMove} onMove={submitMove} />
          <PlayerBar player={view.start.players[me]} color={me} active={playing && turnColor === me} />
        </div>

        <Card className="h-fit flex-1">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium text-stone-900">{t.moves}</h2>
            <Badge tone={view.over ? 'gray' : myTurn ? 'green' : 'amber'}>{view.over ? t.finished : myTurn ? t.yourTurn : t.opponentTurn}</Badge>
          </div>
          <MoveList moves={view.moves} />
          {error && <p className="mt-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{error}</p>}
        </Card>
      </div>

      {view.over && (
        <Modal title={t.result.title}>
          <p className="text-lg font-semibold text-stone-900">{resultText}</p>
          <Button className="mt-6 w-full" onClick={() => navigate(MATCHMAKING)}>
            {t.backToMatchmaking}
          </Button>
        </Modal>
      )}
    </>
  );
}

export default function GamePage() {
  const id = Number(useParams().gameId);
  if (!Number.isInteger(id) || id <= 0) return <GameNotFound />;
  return <GameScreen key={id} gameId={id} />;
}
