import { Gamepad2 } from 'lucide-react';
import { useState } from 'react';
import { cancelAdminGame, fetchAdminGames } from '../../api/admin';
import type { AdminGame, AdminGameSide, AdminGameStatus } from '../../api/admin';
import { Badge } from '../../components/ui/Badge';
import type { Tone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { useApi } from '../../hooks/useApi';
import { vi } from '../../i18n/vi';
import { ConfirmDialog, FlashMessage, QueryState, formatDate, selectClass, useDebounced } from './shared';
import type { Flash } from './shared';

const LIMIT = 10;
const t = vi.admin.games;
const statusTone: Record<AdminGameStatus, Tone> = { WAITING: 'amber', ACTIVE: 'green', FINISHED: 'gray', ABORTED: 'red' };
const side = (s: AdminGameSide | null) => (s ? s.username : '—');

export default function GamesPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminGame | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const q = useDebounced(search.trim());
  const { data, error, loading, reload } = useApi(() => fetchAdminGames({ page, limit: LIMIT, q: q || undefined, status: status || undefined }), `${q}|${status}|${page}`);

  const columns: Column<AdminGame>[] = [
    { key: 'id', header: t.columns.id, render: (g) => `#${g.id}` },
    { key: 'mode', header: t.columns.mode, render: (g) => t.modes[g.mode] },
    { key: 'white', header: t.columns.white, render: (g) => side(g.white) },
    { key: 'black', header: t.columns.black, render: (g) => side(g.black) },
    { key: 'time', header: t.columns.time, render: (g) => g.timeControl },
    { key: 'status', header: t.columns.status, render: (g) => <Badge tone={statusTone[g.status]}>{vi.common.gameStatus[g.status]}</Badge> },
    { key: 'started', header: t.columns.started, render: (g) => formatDate(g.startedAt) },
    { key: 'ended', header: t.columns.ended, render: (g) => formatDate(g.endedAt) },
    { key: 'result', header: t.columns.result, render: (g) => g.result ?? '—' },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (g) =>
        g.status === 'WAITING' || g.status === 'ACTIVE' ? (
          <Button size="sm" variant="danger" onClick={() => setTarget(g)}>
            {t.abort}
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      <FlashMessage flash={flash} />
      <div className="mb-4 flex flex-wrap gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder={t.search}
          className="h-10 min-w-64 flex-1 rounded-lg border border-stone-300 bg-white px-3 text-sm outline-none focus:border-stone-500"
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className={selectClass}
          aria-label={t.columns.status}
        >
          <option value="">{t.allStatuses}</option>
          {(['WAITING', 'ACTIVE', 'FINISHED', 'ABORTED'] as const).map((s) => (
            <option key={s} value={s}>
              {vi.common.gameStatus[s]}
            </option>
          ))}
        </select>
      </div>

      <QueryState error={error} loading={loading} hasData={!!data} onRetry={reload}>
        {data && data.items.length === 0 ? (
          <EmptyState icon={Gamepad2} title={t.emptyTitle} description={t.emptyDesc} />
        ) : (
          data && (
            <>
              <DataTable columns={columns} rows={data.items} getKey={(g) => g.id} />
              <Pagination page={data.page} totalPages={data.totalPages} total={data.total} labels={{ ...vi.admin.pagination, total: t.total }} onPage={setPage} />
            </>
          )
        )}
      </QueryState>

      {target && (
        <ConfirmDialog
          title={t.abortTitle(target.id)}
          description={t.abortDesc}
          confirmLabel={t.abortConfirm}
          withReason
          onClose={() => setTarget(null)}
          onConfirm={async (reason) => {
            await cancelAdminGame(target.id, reason);
            setFlash({ ok: true, text: t.aborted(target.id) });
            setTarget(null);
            reload();
          }}
        />
      )}
    </>
  );
}
