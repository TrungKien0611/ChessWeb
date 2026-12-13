import { History } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchHistory } from '../../api/games';
import type { GameListItem, HistoryFilter } from '../../api/games';
import { getErrorMessage } from '../../api/client';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { useApi } from '../../hooks/useApi';
import { vi } from '../../i18n/vi';
import { ResultBadge } from './resultBadge';

const LIMIT = 10;
const t = vi.history;
const c = t.columns;
const FILTERS: HistoryFilter[] = ['all', 'win', 'loss', 'draw'];

export const formatDate = (iso: string) => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

const columns: Column<GameListItem>[] = [
  {
    key: 'opponent',
    header: c.opponent,
    render: (g) => (
      <span className="flex items-center gap-2 font-medium">
        <Avatar name={g.opponent?.username ?? '?'} size={28} />
        {g.opponent?.username ?? '—'}
      </span>
    ),
  },
  { key: 'color', header: c.color, render: (g) => vi.common.colors[g.color] },
  { key: 'result', header: c.result, render: (g) => (g.outcome ? <ResultBadge result={g.outcome} /> : '—') },
  { key: 'reason', header: c.reason, render: (g) => (g.reason ? (vi.common.endReasons[g.reason as keyof typeof vi.common.endReasons] ?? g.reason) : '—') },
  { key: 'time', header: c.time, render: (g) => g.timeControl },
  { key: 'moves', header: c.moves, render: (g) => g.movesCount },
  { key: 'date', header: c.date, render: (g) => formatDate(g.endedAt) },
];

export default function HistoryPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(() => fetchHistory({ page, limit: LIMIT, result: filter }), `${filter}:${page}`);

  const changeFilter = (f: HistoryFilter) => {
    setFilter(f);
    setPage(1);
  };

  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      <div className="mb-4">
        <Tabs tabs={FILTERS.map((f) => ({ value: f, label: t.filters[f] }))} value={filter} onChange={changeFilter} />
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-red-200 bg-red-50 px-6 py-10 text-center">
          <p className="text-sm font-medium text-red-700">{getErrorMessage(error)}</p>
          <Button variant="outline" onClick={reload}>
            {t.retry}
          </Button>
        </div>
      ) : loading && !data ? (
        <p className="py-16 text-center text-stone-500">{vi.errors.loading}</p>
      ) : data && data.items.length === 0 ? (
        <EmptyState icon={History} title={t.emptyTitle} description={filter === 'all' ? t.emptyDesc : t.emptyFiltered} />
      ) : (
        data && (
          <div className={loading ? 'opacity-60 transition-opacity' : ''}>
            <div className="[&_tbody_tr]:cursor-pointer">
              <DataTable
                columns={columns}
                rows={data.items}
                getKey={(g) => g.id}
                onRowClick={(g) => navigate(`/app/games/${g.id}/replay`)}
              />
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 text-sm text-stone-600">
              <span>{t.total(data.total)}</span>
              <div className="flex items-center gap-3">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  {t.prev}
                </Button>
                <span>{t.page(data.page, Math.max(data.totalPages, 1))}</span>
                <Button size="sm" variant="outline" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>
                  {t.next}
                </Button>
              </div>
            </div>
          </div>
        )
      )}
    </>
  );
}
