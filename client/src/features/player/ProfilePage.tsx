import { SearchX } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import { getErrorCode } from '../../api/games';
import type { GameListItem } from '../../api/games';
import { fetchProfile, fetchRatingHistory } from '../../api/ranking';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { EloChart } from './EloChart';
import { formatDate } from './HistoryPage';
import { OpponentCell } from './OpponentCell';
import { ResultBadge } from './resultBadge';
import { Award, Gamepad2, Percent, Settings, TrendingUp } from 'lucide-react';

const t = vi.profile;

const columns: Column<GameListItem>[] = [
  { key: 'opponent', header: vi.history.columns.opponent, render: (g) => <OpponentCell game={g} /> },
  { key: 'result', header: vi.history.columns.result, render: (g) => (g.outcome ? <ResultBadge result={g.outcome} /> : '—') },
  { key: 'reason', header: vi.history.columns.reason, render: (g) => (g.reason ? (vi.common.endReasons[g.reason as keyof typeof vi.common.endReasons] ?? g.reason) : '—') },
  { key: 'time', header: vi.history.columns.time, render: (g) => g.timeControl },
  { key: 'date', header: vi.history.columns.date, render: (g) => formatDate(g.endedAt) },
];

export default function ProfilePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const param = useParams().id;
  const id = param === undefined ? (user?.id ?? 0) : Number(param);
  const mine = id === user?.id;
  const valid = Number.isInteger(id) && id > 0;

  const profile = useApi(() => (valid ? fetchProfile(id) : Promise.reject(new Error('bad id'))), `p${id}`);
  const rating = useApi(() => (valid ? fetchRatingHistory(id, 50) : Promise.resolve([])), `r${id}`);

  if (profile.loading && !profile.data) return <p className="py-16 text-center text-stone-500">{vi.errors.loading}</p>;
  if (profile.error || !profile.data) {
    const notFound = !valid || getErrorCode(profile.error) === 'NOT_FOUND';
    return (
      <div className="flex flex-col items-center gap-5">
        <EmptyState icon={SearchX} title={t.title} description={notFound ? t.notFound : getErrorMessage(profile.error)} />
        <div className="flex gap-2">
          {!notFound && (
            <Button variant="outline" onClick={profile.reload}>
              {vi.history.retry}
            </Button>
          )}
          <Link to="/app/leaderboard">
            <Button>{t.back}</Button>
          </Link>
        </div>
      </div>
    );
  }

  const p = profile.data;
  return (
    <>
      <PageHeader
        title={t.title}
        description={mine ? t.subtitle : t.otherSubtitle}
        actions={
          mine ? (
            <Link to="/app/settings">
              <Button variant="outline" size="sm">
                <Settings size={14} />
                {vi.userMenu.settings}
              </Button>
            </Link>
          ) : undefined
        }
      />
      <Card>
        <div className="flex items-center gap-4">
          <Avatar name={p.username} size={64} />
          <div>
            <p className="font-serif text-2xl font-medium text-stone-900">{p.username}</p>
            <p className="text-sm text-stone-500">{t.joined(new Date(p.joinedAt).toLocaleDateString('vi-VN'))}</p>
          </div>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t.stats.elo} value={p.elo} icon={TrendingUp} />
        <StatCard label={t.stats.rank} value={p.rank ? `#${p.rank}` : '—'} hint={p.rank ? undefined : t.unranked} icon={Award} />
        <StatCard label={t.stats.games} value={p.games} hint={vi.dashboard.record(p.wins, p.draws, p.losses)} icon={Gamepad2} />
        <StatCard label={t.stats.winRate} value={`${p.winRate}%`} icon={Percent} />
      </div>

      <Card className="mt-4">
        <h2 className="mb-4 font-serif text-xl font-medium text-stone-900">{t.chartTitle}</h2>
        {rating.data && rating.data.length > 0 ? (
          <EloChart points={rating.data} height={280} />
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-stone-300 px-4 text-center text-sm text-stone-500">{t.chartEmpty}</div>
        )}
      </Card>

      <h2 className="mb-3 mt-6 font-serif text-xl font-medium text-stone-900">{t.recent}</h2>
      <div className={mine ? '[&_tbody_tr]:cursor-pointer' : ''}>
        <DataTable columns={columns} rows={p.recent} getKey={(g) => g.id} onRowClick={mine ? (g) => navigate(`/app/games/${g.id}/replay`) : undefined} />
      </div>
    </>
  );
}
