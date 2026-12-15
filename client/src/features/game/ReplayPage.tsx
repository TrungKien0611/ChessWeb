import { SearchX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchGame, getErrorCode } from '../../api/games';
import type { GameDetail } from '../../api/games';
import { getErrorMessage } from '../../api/client';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { useApi } from '../../hooks/useApi';
import { vi } from '../../i18n/vi';
import { ResultBadge } from '../player/resultBadge';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';

const HISTORY = '/app/history';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const t = vi.replay;
const noop = () => {};

function Replay({ game }: { game: GameDetail }) {
  const total = game.moves.length;
  const [ply, setPly] = useState(total); // mở ra ở thế cờ cuối ván
  const go = (n: number) => setPly(Math.min(Math.max(n, 0), total));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(p - 1, 0));
      else if (e.key === 'ArrowRight') setPly((p) => Math.min(p + 1, total));
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const current = ply > 0 ? game.moves[ply - 1] : null;
  const fen = current?.fen ?? START_FEN;
  const lastMove = useMemo(() => (current ? { from: current.uci.slice(0, 2), to: current.uci.slice(2, 4) } : null), [current]);
  const me = game.myColor ?? 'white';
  const opp = me === 'white' ? 'black' : 'white';
  const name = (c: 'white' | 'black') => game[c]?.username ?? '—';
  const reason = game.reason ? (vi.common.endReasons[game.reason as keyof typeof vi.common.endReasons] ?? game.reason) : '';

  return (
    <>
      <PageHeader
        title={t.title}
        description={`${t.vs(name('white'), name('black'))} · ${game.timeControl}`}
        actions={
          <Link to={HISTORY}>
            <Button variant="outline">{t.back}</Button>
          </Link>
        }
      />
      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[min(640px,max(360px,calc(100dvh-16rem)))]">
          <p className="px-1 text-sm font-semibold text-stone-700">
            {name(opp)} <span className="font-normal text-stone-500">({vi.common.colors[opp]})</span>
          </p>
          <GameBoard fen={fen} color={me} canMove={false} lastMove={lastMove} onMove={noop} />
          <p className="px-1 text-sm font-semibold text-stone-700">
            {name(me)} <span className="font-normal text-stone-500">({vi.common.colors[me]})</span>
          </p>
        </div>

        <div className="flex flex-1 flex-col gap-4">
          <Card>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-medium text-stone-900">{t.moves}</h2>
              <span className="flex items-center gap-2 text-sm text-stone-600">
                {game.outcome ? <ResultBadge result={game.outcome} /> : game.result && <Badge>{game.result}</Badge>}
                {reason}
              </span>
            </div>
            <MoveList moves={game.moves} activePly={ply} onSelect={go} className="h-64" />
            <div className="mt-3 grid grid-cols-4 gap-2">
              <Button variant="outline" onClick={() => go(0)} disabled={ply === 0}>
                {t.first}
              </Button>
              <Button variant="outline" onClick={() => go(ply - 1)} disabled={ply === 0}>
                {t.prev}
              </Button>
              <Button variant="outline" onClick={() => go(ply + 1)} disabled={ply === total}>
                {t.next}
              </Button>
              <Button variant="outline" onClick={() => go(total)} disabled={ply === total}>
                {t.last}
              </Button>
            </div>
            <p className="mt-2 text-xs text-stone-500">{ply === 0 ? t.startPos : `${ply} / ${total}`}</p>
          </Card>

          <Card className="flex items-center justify-between gap-3">
            <div>
              <p className="font-serif text-lg font-medium text-stone-900">{t.analysisTitle}</p>
              <p className="text-sm text-stone-600">{t.analysisDesc}</p>
            </div>
            <Link to={`/app/games/${game.id}/analysis`}>
              <Button>{t.analysisOpen}</Button>
            </Link>
          </Card>
        </div>
      </div>
    </>
  );
}

export default function ReplayPage() {
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const { data, error, loading, reload } = useApi(() => (valid ? fetchGame(id) : Promise.reject(new Error('bad id'))), String(id));

  if (loading && !data) return <p className="py-16 text-center text-stone-500">{vi.errors.loading}</p>;
  if (error || !data) {
    const code = valid ? getErrorCode(error) : 'NOT_FOUND';
    const known = code ? t.errors[code] : undefined;
    return (
      <div className="flex flex-col items-center gap-5">
        <EmptyState icon={SearchX} title={t.title} description={known ?? getErrorMessage(error)} />
        <div className="flex gap-2">
          {!known && (
            <Button variant="outline" onClick={reload}>
              {vi.history.retry}
            </Button>
          )}
          <Link to={HISTORY}>
            <Button>{t.back}</Button>
          </Link>
        </div>
      </div>
    );
  }
  return <Replay key={data.id} game={data} />;
}
