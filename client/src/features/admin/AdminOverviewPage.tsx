import { Activity, CalendarDays, Gamepad2, Lock, Users, Wifi } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchAdminStats, fetchAuditLogs } from '../../api/admin';
import type { DayCount } from '../../api/admin';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { useApi } from '../../hooks/useApi';
import { vi } from '../../i18n/vi';
import { QueryState, formatDate } from './shared';
import { describeTarget } from './LogsPage';

const t = vi.admin.overview;
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

function DayChart({ title, data, tooltip, kind }: { title: string; data: DayCount[]; tooltip: string; kind: 'bar' | 'line' }) {
  const rows = data.map((d) => ({ label: dayLabel(d.day), count: d.count }));
  const axes = (
    <>
      <CartesianGrid stroke="#e7e5e4" strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey="label" tickLine={false} axisLine={false} interval={1} tick={{ fill: '#78716c', fontSize: 12 }} />
      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={44} tick={{ fill: '#78716c', fontSize: 12 }} />
      <Tooltip formatter={(v) => [v, tooltip]} contentStyle={{ borderRadius: 12, border: '1px solid #e7e5e4', fontSize: 13 }} />
    </>
  );
  return (
    <Card>
      <h2 className="mb-3 font-serif text-xl font-medium text-stone-900">{title}</h2>
      <ResponsiveContainer width="100%" height={240}>
        {kind === 'bar' ? (
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {axes}
            <Bar dataKey="count" fill="#334d3b" radius={[4, 4, 0, 0]} />
          </BarChart>
        ) : (
          <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {axes}
            <Line type="monotone" dataKey="count" stroke="#334d3b" strokeWidth={2.5} dot={{ r: 3 }} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </Card>
  );
}

export default function AdminOverviewPage() {
  const stats = useApi(fetchAdminStats, 'stats');
  const recent = useApi(() => fetchAuditLogs({ page: 1, limit: 5 }), 'recent');
  const s = stats.data;

  return (
    <div className="space-y-6">
      <PageHeader title={t.title} description={t.subtitle} />
      <QueryState error={stats.error} loading={stats.loading} hasData={!!s} onRetry={stats.reload}>
        {s && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard label={t.stats.totalUsers} value={s.totalUsers} icon={Users} />
              <StatCard label={t.stats.online} value={s.onlineUsers} hint={t.hints.online} icon={Wifi} />
              <StatCard label={t.stats.totalGames} value={s.totalGames} icon={Gamepad2} />
              <StatCard label={t.stats.activeGames} value={s.activeGames} hint={t.hints.activeGames} icon={Activity} />
              <StatCard label={t.stats.gamesToday} value={s.gamesToday} hint={t.hints.gamesToday} icon={CalendarDays} />
              <StatCard label={t.stats.locked} value={s.lockedUsers} hint={t.hints.locked} hintTone={s.lockedUsers > 0 ? 'down' : 'muted'} icon={Lock} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <DayChart title={t.chartUsers} data={s.newUsersByDay} tooltip={t.tooltipUsers} kind="bar" />
              <DayChart title={t.chartGames} data={s.gamesByDay} tooltip={t.tooltipGames} kind="line" />
            </div>
          </div>
        )}
      </QueryState>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-serif text-xl font-medium text-stone-900">{t.recent}</h2>
          <QueryState error={recent.error} loading={recent.loading} hasData={!!recent.data} onRetry={recent.reload}>
            {recent.data && recent.data.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-stone-500">{t.recentEmpty}</p>
            ) : (
              <ul className="divide-y divide-stone-100">
                {recent.data?.items.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <span>
                      <span className="font-semibold text-stone-900">{vi.admin.logs.actions[l.action] ?? l.action}</span>
                      <span className="text-stone-600">
                        {' '}
                        · {describeTarget(l)} · {l.admin?.username}
                      </span>
                    </span>
                    <span className="text-xs text-stone-500">{formatDate(l.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </QueryState>
        </Card>
        <Card>
          <h2 className="mb-3 font-serif text-xl font-medium text-stone-900">{t.reports}</h2>
          <p className="py-6 text-center text-sm text-stone-500">{t.reportsEmpty}</p>
        </Card>
      </div>
    </div>
  );
}
