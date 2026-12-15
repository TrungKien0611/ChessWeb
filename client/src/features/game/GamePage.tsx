import { Cpu, Loader2, SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConnectionStatus } from '../../components/ui/ConnectionStatus';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../hooks/useAuth';
import { useSocket } from '../../hooks/useSocket';
import { vi } from '../../i18n/vi';
import type { Color, PublicPlayer } from '../../types/game';
import { ChatBox } from './ChatBox';
import { GameBoard } from './GameBoard';
import { EloLine, GameOverDialog, resultTexts } from './GameOverDialog';
import { MoveList } from './MoveList';
import { formatClock, LOW_TIME_MS, useClock } from './useClock';
import { useGame } from './useGame';
import type { Presence } from './useGame';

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

/** Ván không tồn tại hoặc không thuộc mình: báo rồi tự về trang Tìm trận. */
function GameMissing() {
  const navigate = useNavigate();
  useEffect(() => {
    const id = setTimeout(() => navigate(MATCHMAKING, { replace: true }), 2500);
    return () => clearTimeout(id);
  }, [navigate]);
  return (
    <div className="flex flex-col items-center gap-5">
      <EmptyState icon={SearchX} title={vi.game.notFound.title} description={vi.game.notFoundRedirect} />
      <Link to={MATCHMAKING}>
        <Button>{vi.game.backToMatchmaking}</Button>
      </Link>
    </div>
  );
}

/** Dòng cảnh báo đối thủ offline, kèm đếm ngược tới lúc họ bị xử thua. */
function OpponentOfflineNotice({ presence }: { presence: Presence }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, []);
  const left = presence.deadline === null ? 0 : Math.max(0, Math.ceil((presence.deadline - Date.now()) / 1000));
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-amber-800">
      <span>{vi.game.opponentLeft(presence.totalSec)}</span>
      <span className="shrink-0 font-mono font-semibold tabular-nums">{vi.game.secondsLeft(left)}</span>
    </div>
  );
}

function PlayerBar({ player, color, active, ms, online, engineName }: { player: PublicPlayer | null; color: Color; active: boolean; ms: number | null; online?: boolean; engineName?: string }) {
  const low = ms !== null && ms < LOW_TIME_MS;
  const clockStyle = low ? 'bg-red-600 text-white' : active ? 'bg-moss text-white' : 'bg-stone-100 text-stone-700';
  return (
    <div className={`flex items-center justify-between rounded-lg border px-3 py-1.5 ${active ? 'border-moss bg-moss/5' : 'border-stone-200 bg-paper'}`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={`h-4 w-4 shrink-0 rounded-full border border-stone-400 ${color === 'white' ? 'bg-[#f7f4ea]' : 'bg-[#2f3531]'}`} />
        {engineName && <Cpu size={18} className="shrink-0 text-stone-600" aria-label={vi.game.engineBadge} />}
        <span className="truncate font-semibold text-stone-900">{engineName ?? player?.username ?? '—'}</span>
        {!engineName && (
          <span className="text-sm text-stone-500">
            {vi.layout.elo} {player?.elo ?? '—'}
          </span>
        )}
        {online !== undefined && (
          <span className="flex shrink-0 items-center gap-1 text-xs text-stone-500">
            <span className={`h-2 w-2 rounded-full ${online ? 'bg-green-500' : 'bg-stone-400'}`} />
            {online ? vi.game.opponentOnline : vi.game.opponentOffline}
          </span>
        )}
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
  const { view, aborted, missing, say, pending, error, myTurn, submitMove, resign, offerDraw, acceptDraw, declineDraw } = useGame(gameId);
  const { status: socketStatus } = useSocket();
  const connected = socketStatus === 'connected';
  const clocks = useClock(view?.clock ?? null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [dialogClosed, setDialogClosed] = useState(false);
  const { refresh } = useAuth();
  const finished = !!view?.over;
  useEffect(() => {
    if (finished) void refresh(); // Elo mới đã được lưu trước khi game:over được gửi
  }, [finished, refresh]);

  const last = view?.moves[view.moves.length - 1];
  const lastMove = pending ?? (last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null);

  if (!view) {
    if (missing) return <GameMissing />;
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-stone-600">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t.loading}
      </div>
    );
  }

  const me = view.start.color;
  const opp: Color = me === 'white' ? 'black' : 'white';
  const turnColor: Color = view.turn === 'w' ? 'white' : 'black';
  const playing = !view.over;
  const engine = view.start.engine ?? null; // ván đấu máy
  const engineThinking = !!engine && playing && turnColor === engine.color;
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
        <div className={`flex w-full shrink-0 flex-col gap-2 ${connected ? 'lg:w-[min(640px,max(360px,calc(100dvh-21rem)))]' : 'lg:w-[min(640px,max(360px,calc(100dvh-24.5rem)))]'}`}>
          {!connected && (
            <div className="flex items-center gap-2 rounded-lg bg-amber-100 px-3 py-1.5 text-sm font-medium text-amber-800" role="status">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t.reconnecting}
            </div>
          )}
          <PlayerBar
            player={view.start.players[opp]}
            color={opp}
            active={playing && turnColor === opp}
            ms={clocks?.[opp] ?? null}
            online={engine ? undefined : view.presence.online}
            engineName={engine?.name}
          />
          <GameBoard fen={pending?.fen ?? view.fen} color={me} canMove={myTurn && playing && connected} lastMove={lastMove} onMove={submitMove} />
          <PlayerBar player={view.start.players[me]} color={me} active={playing && turnColor === me} ms={clocks?.[me] ?? null} />
        </div>

        <Card className="h-fit flex-1">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium text-stone-900">{t.moves}</h2>
            <Badge tone={view.over ? 'gray' : myTurn ? 'green' : 'amber'}>{view.over ? t.finished : myTurn ? t.yourTurn : engineThinking ? t.engineThinking : t.opponentTurn}</Badge>
          </div>
          {playing && !engine && !view.presence.online && (
            <div className="mb-3">
              <OpponentOfflineNotice presence={view.presence} />
            </div>
          )}
          <MoveList moves={view.moves} />
          {!engine && <ChatBox messages={view.chat} myId={view.start.players[me]?.id ?? 0} onSend={say} />}

          {view.over ? (
            <div className="mt-3 rounded-lg bg-stone-100 px-4 py-3">
              <p className="font-semibold text-stone-900">{resultTexts(view.over, me).title}</p>
              <p className="text-sm text-stone-600">{resultTexts(view.over, me).reason}</p>
              <EloLine over={view.over} me={me} rated={view.start.rated} vsEngine={!!engine} className="mt-1 text-sm" />
              <Button className="mt-3 w-full" onClick={() => navigate(MATCHMAKING)}>
                {t.backToMatchmaking}
              </Button>
              <Link to={`/app/games/${gameId}/replay`}>
                <Button variant="outline" className="mt-2 w-full">
                  {t.over.review}
                </Button>
              </Link>
              {view.over.reason !== 'cancelled' && (
                <Link to={`/app/games/${gameId}/analysis`}>
                  <Button variant="outline" className="mt-2 w-full">
                    {t.over.analysis}
                  </Button>
                </Link>
              )}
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

      {aborted && (
        <Modal title={t.aborted.title} onClose={() => navigate(MATCHMAKING)}>
          <p className="text-stone-600">{aborted}</p>
          <Button className="mt-6 w-full" onClick={() => navigate(MATCHMAKING)}>
            {t.aborted.back}
          </Button>
        </Modal>
      )}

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

      {view.over && !dialogClosed && <GameOverDialog gameId={gameId} over={view.over} me={me} rated={view.start.rated} vsEngine={!!engine} onBack={() => navigate(MATCHMAKING)} onClose={() => setDialogClosed(true)} />}
    </>
  );
}

export default function GamePage() {
  const id = Number(useParams().gameId);
  if (!Number.isInteger(id) || id <= 0) return <GameNotFound />;
  return <GameScreen key={id} gameId={id} />;
}
