import { Check, Copy, Users } from 'lucide-react';
import { useState } from 'react';
import { fetchAdminUsers, lockUser, resetUserPassword, unlockUser } from '../../api/admin';
import type { AdminUser } from '../../api/admin';
import { getErrorMessage } from '../../api/client';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import type { Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { ConfirmDialog, FlashMessage, QueryState, formatDate, selectClass, useDebounced } from './shared';
import type { Flash } from './shared';

const LIMIT = 10;
const t = vi.admin.users;
type Dialog = { kind: 'lock' | 'reset'; user: AdminUser } | { kind: 'temp'; user: AdminUser; password: string } | null;

function TempPasswordDialog({ name, password, onClose }: { name: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      // trình duyệt chặn clipboard: người dùng tự bôi đen và sao chép
    }
  };
  return (
    <Modal title={t.tempTitle}>
      <p className="text-sm text-stone-600">{t.tempFor(name)}</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="flex-1 select-all rounded-lg bg-stone-100 px-3 py-2 font-mono text-base text-stone-900">{password}</code>
        <Button variant="outline" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? t.copied : t.copy}
        </Button>
      </div>
      <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">{t.tempWarning}</p>
      <div className="mt-5 flex justify-end">
        <Button onClick={onClose}>{t.done}</Button>
      </div>
    </Modal>
  );
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const q = useDebounced(search.trim());
  const { data, error, loading, reload } = useApi(
    () => fetchAdminUsers({ page, limit: LIMIT, q: q || undefined, role: role || undefined, status: status || undefined }),
    `${q}|${role}|${status}|${page}`,
  );

  const filter = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setPage(1);
  };

  const unlock = async (u: AdminUser) => {
    try {
      await unlockUser(u.id);
      setFlash({ ok: true, text: t.unlocked(u.username) });
      reload();
    } catch (err) {
      setFlash({ ok: false, text: getErrorMessage(err) });
    }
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
    { key: 'games', header: t.columns.games, render: (u) => u.gamesCount },
    { key: 'status', header: t.columns.status, render: (u) => <Badge tone={u.status === 'ACTIVE' ? 'green' : 'red'}>{vi.common.userStatus[u.status]}</Badge> },
    { key: 'created', header: t.columns.created, render: (u) => formatDate(u.createdAt) },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (u) =>
        u.role === 'ADMIN' || u.id === me?.id ? null : ( // không có nút nguy hiểm cho chính mình và admin khác
          <span className="flex gap-2">
            {u.status === 'ACTIVE' ? (
              <Button size="sm" variant="danger" onClick={() => setDialog({ kind: 'lock', user: u })}>
                {t.lock}
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => unlock(u)}>
                {t.unlock}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'reset', user: u })}>
              {t.resetPassword}
            </Button>
          </span>
        ),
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
          onChange={filter(setSearch)}
          placeholder={t.search}
          className="h-10 min-w-64 flex-1 rounded-lg border border-stone-300 bg-white px-3 text-sm outline-none focus:border-stone-500"
        />
        <select value={role} onChange={filter(setRole)} className={selectClass} aria-label={t.columns.role}>
          <option value="">{t.allRoles}</option>
          {(['PLAYER', 'ADMIN'] as const).map((r) => (
            <option key={r} value={r}>
              {vi.common.roles[r]}
            </option>
          ))}
        </select>
        <select value={status} onChange={filter(setStatus)} className={selectClass} aria-label={t.columns.status}>
          <option value="">{t.allStatuses}</option>
          {(['ACTIVE', 'LOCKED'] as const).map((s) => (
            <option key={s} value={s}>
              {vi.common.userStatus[s]}
            </option>
          ))}
        </select>
      </div>

      <QueryState error={error} loading={loading} hasData={!!data} onRetry={reload}>
        {data && data.items.length === 0 ? (
          <EmptyState icon={Users} title={t.emptyTitle} description={t.emptyDesc} />
        ) : (
          data && (
            <>
              <DataTable columns={columns} rows={data.items} getKey={(u) => u.id} />
              <Pagination page={data.page} totalPages={data.totalPages} total={data.total} labels={{ ...vi.admin.pagination, total: t.total }} onPage={setPage} />
            </>
          )
        )}
      </QueryState>

      {dialog?.kind === 'lock' && (
        <ConfirmDialog
          title={t.lockTitle(dialog.user.username)}
          description={t.lockDesc}
          confirmLabel={t.lockConfirm}
          withReason
          onClose={() => setDialog(null)}
          onConfirm={async (reason) => {
            await lockUser(dialog.user.id, reason);
            setFlash({ ok: true, text: t.locked(dialog.user.username) });
            setDialog(null);
            reload();
          }}
        />
      )}
      {dialog?.kind === 'reset' && (
        <ConfirmDialog
          title={t.resetTitle(dialog.user.username)}
          description={t.resetDesc}
          confirmLabel={t.resetConfirm}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const res = await resetUserPassword(dialog.user.id);
            setFlash({ ok: true, text: t.resetOk(dialog.user.username) });
            setDialog({ kind: 'temp', user: dialog.user, password: res.tempPassword });
          }}
        />
      )}
      {dialog?.kind === 'temp' && <TempPasswordDialog name={dialog.user.username} password={dialog.password} onClose={() => setDialog(null)} />}
    </>
  );
}
