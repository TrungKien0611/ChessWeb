import { Activity, BrainCircuit, CalendarDays, Users } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { vi } from '../../i18n/vi';
import { adminStats as s, auditLogs } from '../../mocks/data';

export default function AdminOverviewPage() {
  const t = vi.admin.overview;
  return (
    <div className="space-y-6">
      <PageHeader title={t.title} description={t.subtitle} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t.stats.totalUsers} value={s.totalUsers} hint={t.newUsers(s.newUsersWeek)} hintTone="up" icon={Users} />
        <StatCard label={t.stats.activeGames} value={s.activeGames} hint={t.activeHint} icon={Activity} />
        <StatCard label={t.stats.gamesToday} value={s.gamesToday} hint={t.todayHint} icon={CalendarDays} />
        <StatCard label={t.stats.analyzed} value={s.analyzed} hint={t.analyzedHint} icon={BrainCircuit} />
      </div>
      <Card>
        <h2 className="mb-3 font-serif text-xl font-medium text-stone-900">{t.recent}</h2>
        <ul className="divide-y divide-stone-100">
          {auditLogs.slice(0, 4).map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <span>
                <span className="font-semibold text-stone-900">{vi.admin.logs.actions[l.action]}</span>
                <span className="text-stone-600"> · {l.detail}</span>
              </span>
              <span className="text-xs text-stone-500">{l.time}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
