import { SearchX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link, useParams } from 'react-router-dom';
import { LABELS, fetchAnalysis, requestAnalysis } from '../../api/analysis';
import type { Analysis, AnalysisResult, MoveLabel, SideSummary } from '../../api/analysis';
import { getErrorMessage } from '../../api/client';
import { fetchGame, getErrorCode } from '../../api/games';
import type { GameDetail } from '../../api/games';
import { Badge } from '../../components/ui/Badge';
import type { Tone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { useApi } from '../../hooks/useApi';
import { vi } from '../../i18n/vi';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';

const t = vi.analysis;
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const POLL_MS = 2000;
const noop = () => {};

const tone: Record<MoveLabel, Tone> = { best: 'green', good: 'gray', inaccuracy: 'amber', mistake: 'amber', blunder: 'red' };
const textClass: Partial<Record<MoveLabel, string>> = { best: 'text-emerald-700', inaccuracy: 'text-yellow-600', mistake: 'text-orange-600', blunder: 'font-bold text-red-600' };

function EvalChart({ evals, ply, onPick }: { evals: number[]; ply: number; onPick: (p: number) => void }) {
  const data = evals.map((cp, i) => ({ ply: i, cp }));
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart
        data={data}
        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        onClick={(s) => {
          const i = Number(s?.activeTooltipIndex);
          if (Number.isInteger(i)) onPick(i);
        }}
      >
        <CartesianGrid stroke="#e7e5e4" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="ply" tickLine={false} axisLine={false} tick={{ fill: '#78716c', fontSize: 12 }} />
        <YAxis domain={[-1000, 1000]} tickLine={false} axisLine={false} width={44} tick={{ fill: '#78716c', fontSize: 12 }} />
        <ReferenceLine y={0} stroke="#a8a29e" />
        <ReferenceLine x={ply} stroke="#334d3b" strokeDasharray="4 2" />
        <Tooltip formatter={(v) => [v, t.tooltip]} labelFormatter={(p) => (Number(p) === 0 ? t.startPos : `Ply ${p}`)} contentStyle={{ borderRadius: 12, border: '1px solid #e7e5e4', fontSize: 13 }} />
        <Line type="monotone" dataKey="cp" stroke="#334d3b" strokeWidth={2.5} dot={data.length < 60} activeDot={{ r: 6, cursor: 'pointer' }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function SideCard({ title, side }: { title: string; side: SideSummary }) {
  return (
    <Card>
      <p className="text-sm font-medium text-stone-600">{title}</p>
      <p className="mt-1 font-serif text-4xl font-medium text-stone-900">{side.accuracy === null ? t.noAccuracy : `${side.accuracy}%`}</p>
      <p className="text-xs text-stone-500">{t.accuracy}</p>
      <div className="mt-3 flex flex-wrap gap-1.5" aria-label={t.counts}>
        {LABELS.map((l) => (
          <Badge key={l} tone={tone[l]}>
            {t.labels[l]}: {side[l]}
          </Badge>
        ))}
      </div>
    </Card>
  );
}

function Result({ game, analysis, result, onAsk }: { game: GameDetail; analysis: Analysis; result: AnalysisResult; onAsk: () => void }) {
  const total = game.moves.length;
  const [ply, setPly] = useState(Math.min(total, Math.max(0, result.moves.find((m) => m.label === 'blunder')?.ply ?? total)));
  const go = useCallback((n: number) => setPly(Math.min(Math.max(n, 0), total)), [total]);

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

  const cur = ply > 0 ? game.moves[ply - 1] : null;
  const ev = ply > 0 ? result.moves[ply - 1] : null;
  const fen = cur?.fen ?? START_FEN;
  const lastMove = useMemo(() => (cur ? { from: cur.uci.slice(0, 2), to: cur.uci.slice(2, 4) } : null), [cur]);
  const marks = useMemo(() => Object.fromEntries(result.moves.map((m) => [m.ply, textClass[m.label] ?? 'text-stone-900'])), [result]);
  const me = game.myColor ?? 'white';
  const name = (c: 'white' | 'black') => game[c]?.username ?? '—';
  const ai = analysis.ai;
  const showTip = ev && ev.label !== 'best' && ev.label !== 'good' && ev.bestSan;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <SideCard title={`${vi.common.colors.white} · ${name('white')}`} side={result.white} />
        <SideCard title={`${vi.common.colors.black} · ${name('black')}`} side={result.black} />
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[min(560px,max(340px,calc(100dvh-18rem)))]">
          <GameBoard fen={fen} color={me} canMove={false} lastMove={lastMove} onMove={noop} />
          <div className="min-h-12 rounded-lg bg-stone-100 px-3 py-2 text-sm">
            {ev ? (
              <>
                <span className="font-semibold text-stone-900">{t.moveNo(ev.ply, ev.san)}</span> <Badge tone={tone[ev.label]}>{t.labels[ev.label]}</Badge>
                {showTip && <p className="mt-1 text-stone-600">{t.betterMove(ev.bestSan!, ev.loss)}</p>}
              </>
            ) : (
              <span className="text-stone-500">{t.startPos}</span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-2">
            <Button variant="outline" onClick={() => go(0)} disabled={ply === 0}>
              {vi.replay.first}
            </Button>
            <Button variant="outline" onClick={() => go(ply - 1)} disabled={ply === 0}>
              {vi.replay.prev}
            </Button>
            <Button variant="outline" onClick={() => go(ply + 1)} disabled={ply === total}>
              {vi.replay.next}
            </Button>
            <Button variant="outline" onClick={() => go(total)} disabled={ply === total}>
              {vi.replay.last}
            </Button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-4">
          <Card>
            <h2 className="mb-1 font-serif text-xl font-medium text-stone-900">{t.chartTitle}</h2>
            <p className="mb-2 text-xs text-stone-500">{t.chartHint}</p>
            <EvalChart evals={result.evals} ply={ply} onPick={go} />
            <p className="mt-1 text-xs text-stone-500">{t.depth(result.depth)}</p>
          </Card>
          <Card>
            <h2 className="mb-3 font-serif text-xl font-medium text-stone-900">{t.movesTitle}</h2>
            <MoveList moves={game.moves} activePly={ply} onSelect={go} marks={marks} className="h-56" />
          </Card>
        </div>
      </div>

      {ai?.status === 'DONE' && ai.summary ? (
        <Card>
          <h2 className="mb-2 font-serif text-xl font-medium text-stone-900">{t.aiTitle}</h2>
          <p className="text-stone-700">{ai.summary}</p>
          {!!ai.keyMoments?.length && (
            <div className="mt-4">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-stone-500">{t.aiKeyMoments}</h3>
              <ul className="space-y-2">
                {ai.keyMoments.map((k) => (
                  <li key={k.ply}>
                    <button type="button" onClick={() => go(k.ply)} className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-left hover:bg-stone-50">
                      <span className="font-semibold text-stone-900">{t.moveNo(k.ply, result.moves[k.ply - 1]?.san ?? '')}</span>
                      <span className="block text-sm text-stone-700">{k.explanation}</span>
                      {k.suggestion && <span className="block text-sm text-moss">{k.suggestion}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!ai.tips?.length && (
            <div className="mt-4">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-stone-500">{t.aiTips}</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-stone-700">
                {ai.tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-4 text-xs text-stone-500">{t.aiNote}</p>
        </Card>
      ) : ai?.status === 'PENDING' ? (
        <p className="text-center text-sm text-stone-500">{t.aiPending}</p>
      ) : (
        analysis.aiAvailable &&
        !ai && (
          <div className="text-center">
            <Button variant="outline" onClick={onAsk}>
              {t.aiAsk}
            </Button>
          </div>
        )
      )}
    </div>
  );
}

function Analyzer({ game }: { game: GameDetail }) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setAnalysis(await fetchAnalysis(game.id));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [game.id]);

  const ask = useCallback(async () => {
    setBusy(true);
    setNotice('');
    try {
      const r = await requestAnalysis(game.id);
      setAnalysis(r.data);
      setError('');
      if (r.limited) setNotice(t.aiLimit);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [game.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Đang phân tích (hoặc AI đang viết): hỏi lại mỗi 2 giây
  const polling = analysis?.status === 'PENDING' || analysis?.ai?.status === 'PENDING';
  useEffect(() => {
    if (!polling) return;
    const timer = setTimeout(() => void load(), POLL_MS);
    return () => clearTimeout(timer);
  }, [polling, analysis, load]);

  const pct = analysis?.progress && analysis.progress.total > 0 ? Math.round((analysis.progress.done / analysis.progress.total) * 100) : 0;

  return (
    <>
      <PageHeader
        title={t.title}
        description={`${vi.replay.vs(game.white?.username ?? '—', game.black?.username ?? '—')} · ${game.timeControl}`}
        actions={
          <Link to={`/app/games/${game.id}/replay`}>
            <Button variant="outline">{t.back}</Button>
          </Link>
        }
      />
      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            {t.retry}
          </Button>
        </div>
      )}
      {notice && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-800">{notice}</p>}

      {!analysis ? (
        !error && <p className="py-16 text-center text-stone-500">{vi.errors.loading}</p>
      ) : analysis.status === 'NONE' ? (
        <Card className="mx-auto max-w-xl text-center">
          <p className="text-stone-600">{t.startDesc}</p>
          <Button className="mt-4" disabled={busy} onClick={ask}>
            {t.start}
          </Button>
        </Card>
      ) : analysis.status === 'PENDING' ? (
        <Card className="mx-auto max-w-xl text-center">
          <p className="font-serif text-xl font-medium text-stone-900">{t.pending}</p>
          <div className="mx-auto mt-4 h-2.5 w-full overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-moss transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm text-stone-600">{t.progress(analysis.progress?.done ?? 0, analysis.progress?.total ?? 0)}</p>
          <p className="mt-1 text-xs text-stone-500">{t.pendingDesc}</p>
        </Card>
      ) : analysis.status === 'FAILED' ? (
        <Card className="mx-auto max-w-xl text-center">
          <p className="font-serif text-xl font-medium text-red-700">{t.failed}</p>
          <p className="mt-1 text-sm text-stone-600">{analysis.error}</p>
          <Button className="mt-4" disabled={busy} onClick={ask}>
            {t.retry}
          </Button>
        </Card>
      ) : (
        analysis.result && <Result game={game} analysis={analysis} result={analysis.result} onAsk={ask} />
      )}
    </>
  );
}

export default function AnalysisPage() {
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const { data, error, loading, reload } = useApi(() => (valid ? fetchGame(id) : Promise.reject(new Error('bad id'))), `analysis-${id}`);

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
              {t.retry}
            </Button>
          )}
          <Link to="/app/history">
            <Button>{vi.replay.back}</Button>
          </Link>
        </div>
      </div>
    );
  }
  return <Analyzer key={data.id} game={data} />;
}
