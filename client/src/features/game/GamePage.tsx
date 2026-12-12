import { SearchX } from 'lucide-react';
import { useState } from 'react';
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
import { GameOverDialog, resultTexts } from './GameOverDialog';
import { MoveList } from './MoveList';
import { formatClock, LOW_TIME_MS, useClock } from './useClock';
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

function PlayerBar({ player, color, active, ms }: { player: PublicPlayer | null; color: Color; active: boolean; ms: number | null }) {
  const low = ms !== null && ms < LOW_TIME_MS;
  const clockStyle = low ? 'bg-red-600 text-white' : active ? 'bg-moss text-white' : 'bg-stone-100 text-stone-700';
  return (
    <div className={`flex items-center justify-between rounded-lg border px-3 py-1.5 ${active ? 'border-moss bg-moss/5' : 'border-stone-200 bg-paper'}`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={`h-4 w-4 shrink-0 rounded-full border border-stone-400 ${color === 'white' ? 'bg-[#f7f4ea]' : 'bg-[#2f3531]'}`} />
        <span className="truncate font-semibold text-stone-900">{player?.username ?? '—'}</span>
        <span className="text-sm text-stone-500">
          {vi.layout.elo} {player?.elo ?? '—'}
        </span>
      </div>
      <span
        aria-label={vi.game.clockLabel}
        className={`rounded-md px-3 py-1 font-mono text-lg font-semibold tabular-nums ${clockStyle} ${low && active ? 'animate-pulse' : ''}`}
      >
        {ms === null ? '--:--' : formatClock(ms)}
      </span>
    </div>
  );
}

function GameScreen({ gameId }: { gameId: number }) {
  const t = vi.game;
  const navigate = useNavigate();
  const { view, pending, error, myTurn, submitMove, resign, offerDraw, acceptDraw, declineDraw } = useGame(gameId);
  const clocks = useClock(view?.clock ?? null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [dialogClosed, setDialogClosed] = useState(false);

  const last = view?.moves[view.moves.length - 1];
  const lastMove = pending ?? (last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null);

  if (!view) return <GameNotFound />;

  const me = view.start.color;
  const opp: Color = me === 'white' ? 'black' : 'white';
  const turnColor: Color = view.turn === 'w' ? 'white' : 'black';
  const playing = !view.over;
  const drawFromOpp = view.draw === opp;
  const drawFromMe = view.draw === me;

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
          <PlayerBar player={view.start.players[opp]} color={opp} active={playing && turnColor === opp} ms={clocks?.[opp] ?? null} />
          <GameBoard fen={pending?.fen ?? view.fen} color={me} canMove={myTurn && playing} lastMove={lastMove} onMove={submitMove} />
          <PlayerBar player={view.start.players[me]} color={me} active={playing && turnColor === me} ms={clocks?.[me] ?? null} />
        </div>

        <Card className="h-fit flex-1">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium text-stone-900">{t.moves}</h2>
            <Badge tone={view.over ? 'gray' : myTurn ? 'green' : 'amber'}>{view.over ? t.finished : myTurn ? t.yourTurn : t.opponentTurn}</Badge>
          </div>
          <MoveList moves={view.moves} />

          {view.over ? (
            <div className="mt-3 rounded-lg bg-stone-100 px-4 py-3">
              <p className="font-semibold text-stone-900">{resultTexts(view.over, me).title}</p>
              <p className="text-sm text-stone-600">{resultTexts(view.over, me).reason}</p>
              <Button className="mt-3 w-full" onClick={() => navigate(MATCHMAKING)}>
                {t.backToMatchmaking}
              </Button>
              <Button variant="outline" className="mt-2 w-full" disabled title={t.over.reviewSoon}>
                {t.over.review}
              </Button>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {drawFromOpp && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                  <p className="text-sm font-semibold text-amber-800">{t.drawOffer.incoming}</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" onClick={acceptDraw}>
                      {t.drawOffer.accept}
                    </Button>
                    <Button size="sm" variant="outline" onClick={declineDraw}>
                      {t.drawOffer.decline}
                    </Button>
                  </div>
                </div>
              )}
              {drawFromMe && <p className="text-sm font-medium text-amber-700">{t.drawOffer.sent}</p>}
              {view.notice && <p className="text-sm font-medium text-stone-600">{view.notice}</p>}
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" disabled={view.draw !== null} onClick={offerDraw}>
                  {t.offerDraw}
                </Button>
                <Button variant="danger" className="flex-1" onClick={() => setConfirmResign(true)}>
                  {t.resign}
                </Button>
              </div>
            </div>
          )}
          {error && <p className="mt-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{error}</p>}
        </Card>
      </div>

      {confirmResign && playing && (
        <Modal title={t.resignConfirm.title} onClose={() => setConfirmResign(false)}>
          <p className="text-stone-600">{t.resignConfirm.desc}</p>
          <div className="mt-6 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setConfirmResign(false)}>
              {t.resignConfirm.no}
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                setConfirmResign(false);
                resign();
              }}
            >
              {t.resignConfirm.yes}
            </Button>
          </div>
        </Modal>
      )}

      {view.over && !dialogClosed && <GameOverDialog over={view.over} me={me} onBack={() => navigate(MATCHMAKING)} onClose={() => setDialogClosed(true)} />}
    </>
  );
}

export default function GamePage() {
  const id = Number(useParams().gameId);
  if (!Number.isInteger(id) || id <= 0) return <GameNotFound />;
  return <GameScreen key={id} gameId={id} />;
}
