import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';

export default function ProfilePage() {
  const { user } = useAuth();
  if (!user) return null;
  const t = vi.profile;
  const fields = [
    [t.fields.username, user.username],
    [t.fields.email, user.email],
    [t.fields.joined, new Date(user.created_at).toLocaleDateString('vi-VN')],
  ];
  const stats = [
    [t.stats.elo, user.elo],
    [t.stats.wins, user.wins],
    [t.stats.draws, user.draws],
    [t.stats.losses, user.losses],
  ];
  return (
    <>
      <PageHeader title={t.title} description={t.subtitle} />
      <Card>
        <div className="flex items-center gap-4">
          <Avatar name={user.username} size={64} className="bg-moss text-white" />
          <div>
            <p className="font-serif text-2xl font-medium text-stone-900">{user.username}</p>
            <Badge tone="green">{vi.common.roles[user.role]}</Badge>
          </div>
        </div>
        <dl className="mt-6 grid gap-4 sm:grid-cols-3">
          {fields.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs font-semibold uppercase tracking-wider text-stone-500">{k}</dt>
              <dd className="mt-1 text-sm font-medium text-stone-900">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-stone-100 pt-6 sm:grid-cols-4">
          {stats.map(([k, v]) => (
            <div key={k} className="rounded-xl bg-cream p-4 text-center">
              <p className="font-serif text-3xl font-medium text-stone-900">{v}</p>
              <p className="text-xs text-stone-500">{k}</p>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
