import { useState } from 'react';
import { Badge } from '../../components/ui/Badge';
import type { Tone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { Notice } from '../../components/ui/Notice';
import { PageHeader } from '../../components/ui/PageHeader';
import { vi } from '../../i18n/vi';
import { adminGames } from '../../mocks/data';
import type { AdminGame } from '../../mocks/data';

const statusTone: Record<AdminGame['status'], Tone> = { WAITING: 'amber', ACTIVE: 'green', FINISHED: 'gray', ABORTED: 'red' };

export default function GamesPage() {
  const t = vi.admin.games;
  const [games, setGames] = useState(adminGames);
  const [notice, setNotice] = useState('');

  const abort = (g: AdminGame) => {
    setGames((list) => list.map((x) => (x.id === g.id ? { ...x, status: 'ABORTED' } : x)));
    setNotice(t.aborted(g.id));
  };

  const columns: Column<AdminGame>[] = [
    { key: 'id', header: t.columns.id, render: (g) => `#${g.id}` },
    { key: 'mode', header: t.columns.mode, render: (g) => t.modes[g.mode] },
    { key: 'white', header: t.columns.white, render: (g) => g.white ?? t.engine },
    { key: 'black', header: t.columns.black, render: (g) => g.black ?? (g.status === 'WAITING' ? '—' : t.engine) },
    { key: 'time', header: t.columns.time, render: (g) => g.timeControl },
    { key: 'status', header: t.columns.status, render: (g) => <Badge tone={statusTone[g.status]}>{vi.common.gameStatus[g.status]}</Badge> },
    { key: 'started', header: t.columns.started, render: (g) => g.startedAt },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (g) =>
        g.status === 'WAITING' || g.status === 'ACTIVE' ? (
          <Button size="sm" variant="danger" onClick={() => abort(g)}>
            {t.abort}
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      {notice && <Notice>{notice}</Notice>}
      <DataTable columns={columns} rows={games} getKey={(g) => g.id} />
    </>
  );
}
