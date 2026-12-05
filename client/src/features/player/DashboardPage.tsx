import { Award, Gamepad2, Percent, Swords, TrendingUp } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { gameHistory, playerStats as s } from '../../mocks/data';
import { EloChart } from './EloChart';
import { EloChange, ResultBadge } from './resultBadge';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const t = vi.dashboard;
  const elo = user?.elo ?? 1200;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-medium tracking-tight text-stone-900 sm:text-4xl">{t.greeting(user?.username ?? '')}</h1>
          <p className="mt-1 text-sm text-stone-600">{t.subtitle}</p>
        </div>
        <Button onClick={() => navigate('/app/matchmaking')}>
          <Swords size={16} />
          {t.playNow}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t.stats.elo} value={elo} hint={t.eloWeek(s.eloWeek)} hintTone="up" icon={TrendingUp} />
        <StatCard label={t.stats.games} value={s.games} hint={t.gamesMonth(s.gamesMonth)} icon={Gamepad2} />
        <StatCard label={t.stats.winRate} value={`${Math.round((s.wins / s.games) * 100)}%`} hint={t.record(s.wins, s.draws, s.losses)} icon={Percent} />
        <StatCard label={t.stats.rank} value={`#${s.rank}`} hint={t.topPercent(Math.ceil((s.rank / s.totalPlayers) * 100))} icon={Award} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="font-serif text-xl font-medium text-stone-900">{t.eloChart.title}</h2>
          <p className="mb-4 text-sm text-stone-500">{t.eloChart.subtitle(14)}</p>
          <EloChart current={elo} />
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium text-stone-900">{t.recent.title}</h2>
            <button type="button" onClick={() => navigate('/app/history')} className="text-sm font-semibold text-moss hover:underline">
              {t.recent.viewAll}
            </button>
          </div>
          <ul className="divide-y divide-stone-100">
            {gameHistory.slice(0, 5).map((g) => (
              <li key={g.id} className="flex items-center gap-3 py-3">
                <Avatar name={g.opponent} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-stone-900">
                    {t.recent.vs} {g.opponent}
                  </p>
                  <p className="text-xs text-stone-500">
                    {g.timeControl} · {g.date}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <ResultBadge result={g.result} />
                  <EloChange value={g.eloChange} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
