import { ScrollText } from 'lucide-react';
import { useState } from 'react';
import { AUDIT_ACTIONS, fetchAuditLogs } from '../../api/admin';
import type { AuditLog } from '../../api/admin';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { useApi } from '../../hooks/useApi';
import { vi } from '../../i18n/vi';
import { QueryState, formatDate, selectClass } from './shared';

const LIMIT = 15;
const t = vi.admin.logs;

export const describeTarget = (l: AuditLog) => {
  if (!l.targetType) return '—';
  return `${t.targetTypes[l.targetType] ?? l.targetType} ${l.targetName ?? `#${l.targetId}`}`;
};

const columns: Column<AuditLog>[] = [
  { key: 'time', header: t.columns.time, render: (l) => formatDate(l.createdAt) },
  { key: 'actor', header: t.columns.actor, render: (l) => <span className="font-medium">{l.admin?.username ?? '—'}</span> },
  { key: 'action', header: t.columns.action, render: (l) => t.actions[l.action] ?? l.action },
  { key: 'target', header: t.columns.target, render: describeTarget },
  { key: 'reason', header: t.columns.reason, render: (l) => <span className="text-stone-600">{l.reason ?? '—'}</span> },
  { key: 'ip', header: t.columns.ip, render: (l) => <span className="text-stone-500">{l.ip ?? '—'}</span> },
];

export default function LogsPage() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(() => fetchAuditLogs({ page, limit: LIMIT, action: action || undefined }), `${action}|${page}`);

  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      <div className="mb-4">
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          className={selectClass}
          aria-label={t.columns.action}
        >
          <option value="">{t.allActions}</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {t.actions[a]}
            </option>
          ))}
        </select>
      </div>
      <QueryState error={error} loading={loading} hasData={!!data} onRetry={reload}>
        {data && data.items.length === 0 ? (
          <EmptyState icon={ScrollText} title={t.emptyTitle} description={t.emptyDesc} />
        ) : (
          data && (
            <>
              <DataTable columns={columns} rows={data.items} getKey={(l) => l.id} />
              <Pagination page={data.page} totalPages={data.totalPages} total={data.total} labels={{ ...vi.admin.pagination, total: t.total }} onPage={setPage} />
            </>
          )
        )}
      </QueryState>
    </>
  );
}
