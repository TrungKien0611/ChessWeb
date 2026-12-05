import { useState } from 'react';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { Notice } from '../../components/ui/Notice';
import { PageHeader } from '../../components/ui/PageHeader';
import { vi } from '../../i18n/vi';
import { adminUsers } from '../../mocks/data';
import type { AdminUser } from '../../mocks/data';

export default function UsersPage() {
  const t = vi.admin.users;
  const [users, setUsers] = useState(adminUsers);
  const [notice, setNotice] = useState('');

  const toggleLock = (u: AdminUser) => {
    const status = u.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, status } : x)));
    setNotice(status === 'LOCKED' ? t.locked(u.username) : t.unlocked(u.username));
  };

  const columns: Column<AdminUser>[] = [
    { key: 'id', header: t.columns.id, render: (u) => u.id },
    {
      key: 'user',
      header: t.columns.user,
      render: (u) => (
        <span className="flex items-center gap-2">
          <Avatar name={u.username} size={32} />
          <span>
            <span className="block font-semibold">{u.username}</span>
            <span className="block text-xs text-stone-500">{u.email}</span>
          </span>
        </span>
      ),
    },
    { key: 'role', header: t.columns.role, render: (u) => <Badge tone={u.role === 'ADMIN' ? 'blue' : 'gray'}>{vi.common.roles[u.role]}</Badge> },
    { key: 'elo', header: t.columns.elo, render: (u) => u.elo },
    { key: 'status', header: t.columns.status, render: (u) => <Badge tone={u.status === 'ACTIVE' ? 'green' : 'red'}>{vi.common.userStatus[u.status]}</Badge> },
    { key: 'created', header: t.columns.created, render: (u) => u.createdAt },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (u) => (
        <span className="flex gap-2">
          <Button size="sm" variant={u.status === 'ACTIVE' ? 'danger' : 'outline'} disabled={u.role === 'ADMIN'} onClick={() => toggleLock(u)}>
            {u.status === 'ACTIVE' ? t.lock : t.unlock}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setNotice(t.reset(u.username))}>
            {t.resetPassword}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      {notice && <Notice>{notice}</Notice>}
      <DataTable columns={columns} rows={users} getKey={(u) => u.id} />
    </>
  );
}
