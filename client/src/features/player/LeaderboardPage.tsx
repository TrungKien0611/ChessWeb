import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { leaderboard } from '../../mocks/data';

type Row = (typeof leaderboard)[number];

export default function LeaderboardPage() {
  const { user } = useAuth();
  const c = vi.leaderboard.columns;
  const columns: Column<Row>[] = [
    { key: 'rank', header: c.rank, className: 'w-16', render: (r) => <span className="font-serif text-lg font-medium">{r.rank}</span> },
    {
      key: 'player',
      header: c.player,
      render: (r) => (
        <span className="flex items-center gap-2 font-medium">
          <Avatar name={r.username} size={28} />
          {r.username}
          {r.username === user?.username && <Badge tone="green">{vi.common.you}</Badge>}
        </span>
      ),
    },
    { key: 'elo', header: c.elo, render: (r) => <span className="font-semibold">{r.elo}</span> },
    { key: 'record', header: c.record, render: (r) => `${r.wins} / ${r.draws} / ${r.losses}` },
  ];
  return (
    <>
      <PageHeader title={vi.leaderboard.title} description={vi.leaderboard.subtitle} />
      <DataTable columns={columns} rows={leaderboard} getKey={(r) => r.rank} />
    </>
  );
}
