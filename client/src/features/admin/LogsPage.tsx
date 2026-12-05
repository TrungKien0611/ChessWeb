import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { vi } from '../../i18n/vi';
import { auditLogs } from '../../mocks/data';

type Row = (typeof auditLogs)[number];
const c = vi.admin.logs.columns;

const columns: Column<Row>[] = [
  { key: 'time', header: c.time, render: (l) => l.time },
  { key: 'actor', header: c.actor, render: (l) => <span className="font-medium">{l.actor}</span> },
  { key: 'action', header: c.action, render: (l) => vi.admin.logs.actions[l.action] ?? l.action },
  { key: 'detail', header: c.detail, render: (l) => <span className="text-stone-600">{l.detail}</span> },
];

export default function LogsPage() {
  return (
    <>
      <PageHeader title={vi.admin.logs.title} description={vi.admin.logs.subtitle} />
      <DataTable columns={columns} rows={auditLogs} getKey={(l) => l.id} />
    </>
  );
}
