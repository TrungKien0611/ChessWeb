import { Award, Gamepad2, Percent, Swords, TrendingUp } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Cpu } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { fetchStats } from '../../api/games';
import { getErrorMessage } from '../../api/client';
import { fetchRatingHistory } from '../../api/ranking';
import { useApi } from '../../hooks/useApi';
import { EloChart } from './EloChart';
import { formatDate } from './HistoryPage';
import { ResultBadge } from './resultBadge';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const t = vi.dashboard;
  const { data: s, error, reload } = useApi(fetchStats, 'stats');
  const uid = user?.id ?? 0;
  const rating = useApi(() => fetchRatingHistory(uid, 30), `rating${uid}`);
  const elo = s?.elo ?? user?.elo ?? 1200;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-medium tracking-tight text-stone-900 sm:text-4xl">{t.greeting(user?.username ?? '')}</h1>
          <p className="mt-1 text-sm text-stone-600">{t.subtitle}</p>
        </div>
        <Button onClick={() => navigate('/app/matchmaking')}>
          <Swords size={16} />
          {t.playNow}
        </Button>
      </div>

      {!!error && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
          {getErrorMessage(error)}
          <Button size="sm" variant="outline" onClick={reload}>
            {vi.history.retry}
          </Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t.stats.elo} value={elo} icon={TrendingUp} />
        <StatCard label={t.stats.games} value={s?.games ?? '—'} hint={s ? t.record(s.wins, s.draws, s.losses) : undefined} icon={Gamepad2} />
        <StatCard label={t.stats.winRate} value={s ? `${s.winRate}%` : '—'} icon={Percent} />
        <StatCard label={t.stats.rank} value={s?.rank ? `#${s.rank}` : '—'} hint={s && !s.rank ? t.rankNone : undefined} icon={Award} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="font-serif text-xl font-medium text-stone-900">{t.eloChart.title}</h2>
          {rating.data && rating.data.length > 0 ? (
            <>
              <p className="mb-4 text-sm text-stone-500">{t.eloChart.subtitle(rating.data.length)}</p>
              <EloChart points={rating.data} />
            </>
          ) : (
            <div className="mt-4 flex h-64 items-center justify-center rounded-lg border border-dashed border-stone-300 px-4 text-center text-sm text-stone-500">
              {rating.loading ? vi.errors.loading : t.eloEmpty}
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium text-stone-900">{t.recent.title}</h2>
            <button type="button" onClick={() => navigate('/app/history')} className="text-sm font-semibold text-moss hover:underline">
              {t.recent.viewAll}
            </button>
          </div>
          {!s && !error && <p className="py-6 text-center text-sm text-stone-500">{vi.errors.loading}</p>}
          {s && s.recent.length === 0 && <p className="py-6 text-center text-sm text-stone-500">{t.recent.empty}</p>}
          <ul className="divide-y divide-stone-100">
            {(s?.recent ?? []).map((g) => (
              <li key={g.id} onClick={() => navigate(`/app/games/${g.id}/replay`)} className="flex cursor-pointer items-center gap-3 py-3 hover:bg-stone-50/60">
                {g.mode === 'PVE' ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-stone-200 text-stone-600">
                    <Cpu size={20} />
                  </span>
                ) : (
                  <Avatar name={g.opponent?.username ?? '?'} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-stone-900">
                    {t.recent.vs} {g.opponent?.username ?? '—'}
                  </p>
                  <p className="text-xs text-stone-500">
                    {g.timeControl} · {formatDate(g.endedAt)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {g.outcome && <ResultBadge result={g.outcome} />}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
