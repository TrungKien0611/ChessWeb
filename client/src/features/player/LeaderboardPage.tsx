import { Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import { fetchLeaderboard } from '../../api/ranking';
import type { LeaderboardEntry } from '../../api/ranking';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';

const LIMIT = 20;
const t = vi.leaderboard;
const c = t.columns;

export default function LeaderboardPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(() => fetchLeaderboard({ page, limit: LIMIT }), String(page));

  const columns: Column<LeaderboardEntry>[] = [
    { key: 'rank', header: c.rank, className: 'w-16', render: (r) => <span className="font-serif text-lg font-medium">{r.rank}</span> },
    {
      key: 'player',
      header: c.player,
      render: (r) => (
        <Link to={r.id === user?.id ? '/app/profile' : `/app/profile/${r.id}`} className="flex items-center gap-2 font-medium hover:text-moss hover:underline">
          <Avatar name={r.username} size={28} />
          {r.username}
          {r.id === user?.id && <Badge tone="green">{vi.common.you}</Badge>}
        </Link>
      ),
    },
    { key: 'elo', header: c.elo, render: (r) => <span className="font-semibold">{r.elo}</span> },
    { key: 'games', header: c.games, render: (r) => r.games },
    { key: 'winRate', header: c.winRate, render: (r) => `${r.winRate}%` },
  ];

  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />

      {error ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-red-200 bg-red-50 px-6 py-10 text-center">
          <p className="text-sm font-medium text-red-700">{getErrorMessage(error)}</p>
          <Button variant="outline" onClick={reload}>
            {vi.history.retry}
          </Button>
        </div>
      ) : loading && !data ? (
        <p className="py-16 text-center text-stone-500">{vi.errors.loading}</p>
      ) : (
        data && (
          <>
            <Card className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">{t.myRank}</p>
                {data.me?.rank ? (
                  <p className="font-serif text-3xl font-medium text-stone-900">
                    #{data.me.rank} <span className="text-base font-normal text-stone-600">· {t.myRankLine(data.me.elo, data.me.games, data.me.winRate)}</span>
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-stone-600">{t.noRank}</p>
                )}
              </div>
              <p className="text-xs text-stone-500">{t.rankNote}</p>
            </Card>

            {data.items.length === 0 ? (
              <EmptyState icon={Trophy} title={t.emptyTitle} description={t.emptyDesc} />
            ) : (
              <div className={loading ? 'opacity-60 transition-opacity' : ''}>
                <DataTable columns={columns} rows={data.items} getKey={(r) => r.id} rowClassName={(r) => (r.id === user?.id ? 'bg-moss/10 font-semibold' : '')} />
                <Pagination page={data.page} totalPages={data.totalPages} total={data.total} labels={t.pager} onPage={setPage} />
              </div>
            )}
          </>
        )
      )}
    </>
  );
}
