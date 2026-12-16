import { useState } from 'react';
import type { FormEvent } from 'react';
import { changePasswordApi, getErrorCode, updateUsernameApi } from '../../api/user';
import { getErrorMessage } from '../../api/client';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Notice } from '../../components/ui/Notice';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { formatDate } from './HistoryPage';

const t = vi.settings;
type Tab = 'info' | 'security';

const errorText = (err: unknown) => t.errors[getErrorCode(err) ?? ''] ?? getErrorMessage(err);
const Error_ = ({ children }: { children: string }) => (
  <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
    {children}
  </p>
);

// Độ mạnh đơn giản: độ dài + chữ hoa/thường + số + ký tự đặc biệt (0-4)
const strengthOf = (p: string) => {
  if (!p) return -1;
  let score = 0;
  if (p.length >= 8) score++;
  if (p.length >= 12) score++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) score++;
  return Math.min(score, 4);
};
const STRENGTH_COLORS = ['bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-lime-600', 'bg-emerald-600'];

function InfoTab() {
  const { user, updateUser } = useAuth();
  const [name, setName] = useState(user?.username ?? '');
  const [saving, setSaving] = useState(false);
  const [ok, setOk] = useState('');
  const [error, setError] = useState('');
  if (!user) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setOk('');
    setError('');
    const next = name.trim();
    if (next === user.username) return setOk(t.unchanged);
    setSaving(true);
    try {
      const updated = await updateUsernameApi(next);
      updateUser(updated);
      setName(updated.username);
      setOk(t.saved);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <div className="mb-6 flex items-center gap-4">
        <Avatar name={user.username} size={80} />
        <div>
          <p className="text-lg font-semibold text-stone-900">{user.username}</p>
          <Badge tone={user.role === 'ADMIN' ? 'blue' : 'green'}>{user.role === 'ADMIN' ? vi.layout.roleLabel.admin : vi.layout.roleLabel.player}</Badge>
        </div>
      </div>
      <dl className="mb-6 grid gap-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-stone-500">{t.email}</dt>
          <dd className="break-all font-medium text-stone-900">{user.email}</dd>
        </div>
        <div>
          <dt className="text-stone-500">{t.role}</dt>
          <dd className="font-medium text-stone-900">{user.role === 'ADMIN' ? vi.layout.roleLabel.admin : vi.layout.roleLabel.player}</dd>
        </div>
        <div>
          <dt className="text-stone-500">{t.joined}</dt>
          <dd className="font-medium text-stone-900">{formatDate(user.created_at)}</dd>
        </div>
      </dl>
      <form onSubmit={submit} className="max-w-md" noValidate>
        {ok && <Notice>{ok}</Notice>}
        {error && <Error_>{error}</Error_>}
        <Input id="username" label={t.username} value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="username" />
        <p className="mt-1 text-xs text-stone-500">{t.usernameHint}</p>
        <Button type="submit" className="mt-4" disabled={saving}>
          {saving ? t.saving : t.save}
        </Button>
      </form>
    </Card>
  );
}

function SecurityTab() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ok, setOk] = useState('');
  const [error, setError] = useState('');
  const strength = strengthOf(next);
  const type = show ? 'text' : 'password';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setOk('');
    if (next.length < 8) return setError(t.tooShort);
    if (next === current) return setError(t.sameAsOld);
    if (next !== confirm) return setError(t.mismatch);
    setError('');
    setSaving(true);
    try {
      await changePasswordApi({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      setShow(false);
      setOk(t.passwordChanged);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
        {ok && <Notice>{ok}</Notice>}
        {error && <Error_>{error}</Error_>}
        <Input id="current-password" type={type} label={t.currentPassword} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        <div>
          <Input id="new-password" type={type} label={t.newPassword} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          {strength >= 0 && (
            <div className="mt-2" aria-live="polite">
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={`h-1.5 flex-1 rounded-full ${i < Math.max(strength, 1) ? STRENGTH_COLORS[strength] : 'bg-stone-200'}`} />
                ))}
              </div>
              <p className="mt-1 text-xs text-stone-500">
                {t.strength.label}: {t.strength.levels[strength]}
              </p>
            </div>
          )}
        </div>
        <Input id="confirm-password" type={type} label={t.confirmPassword} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        {confirm && next !== confirm && <p className="text-xs text-red-700">{t.mismatch}</p>}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={saving || !current || !next || !confirm}>
            {saving ? t.saving : t.changePassword}
          </Button>
          <Button variant="ghost" onClick={() => setShow((s) => !s)} aria-pressed={show}>
            {show ? t.hide : t.show}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>('info');
  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      <div className="mb-6">
        <Tabs<Tab>
          tabs={[
            { value: 'info', label: t.tabs.info },
            { value: 'security', label: t.tabs.security },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      {tab === 'info' ? <InfoTab /> : <SecurityTab />}
    </>
  );
}
