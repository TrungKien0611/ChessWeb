import { Avatar } from '../../components/ui/Avatar';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { vi } from '../../i18n/vi';
import { gameHistory } from '../../mocks/data';
import type { GameRow } from '../../mocks/data';
import { EloChange, ResultBadge } from './resultBadge';

const c = vi.history.columns;
const columns: Column<GameRow>[] = [
  {
    key: 'opponent',
    header: c.opponent,
    render: (g) => (
      <span className="flex items-center gap-2 font-medium">
        <Avatar name={g.opponent} size={28} />
        {g.opponent}
      </span>
    ),
  },
  { key: 'color', header: c.color, render: (g) => vi.common.colors[g.color] },
  { key: 'result', header: c.result, render: (g) => <ResultBadge result={g.result} /> },
  { key: 'reason', header: c.reason, render: (g) => vi.common.endReasons[g.reason] ?? g.reason },
  { key: 'time', header: c.time, render: (g) => g.timeControl },
  { key: 'elo', header: c.elo, render: (g) => <EloChange value={g.eloChange} /> },
  { key: 'date', header: c.date, render: (g) => g.date },
];

export default function HistoryPage() {
  return (
    <>
      <PageHeader title={vi.history.title} description={vi.history.subtitle} />
      <DataTable columns={columns} rows={gameHistory} getKey={(g) => g.id} />
    </>
  );
}
