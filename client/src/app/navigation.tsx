import { Award, History, LayoutDashboard, ScrollText, Settings, Swords, Trophy, UserRound, Users, Gamepad2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { vi } from '../i18n/vi';
import type { Role } from '../types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export type LayoutKind = 'player' | 'admin';

export const homePath = (role: Role) => (role === 'ADMIN' ? '/admin' : '/app');

export const NAV: Record<LayoutKind, NavItem[]> = {
  player: [
    { to: '/app', label: vi.nav.player.overview, icon: LayoutDashboard, end: true },
    { to: '/app/matchmaking', label: vi.nav.player.matchmaking, icon: Swords },
    { to: '/app/history', label: vi.nav.player.history, icon: History },
    { to: '/app/leaderboard', label: vi.nav.player.leaderboard, icon: Award },
    { to: '/app/tournaments', label: vi.nav.player.tournaments, icon: Trophy },
    { to: '/app/profile', label: vi.nav.player.profile, icon: UserRound },
    { to: '/app/settings', label: vi.nav.player.settings, icon: Settings },
  ],
  admin: [
    { to: '/admin', label: vi.nav.admin.overview, icon: LayoutDashboard, end: true },
    { to: '/admin/users', label: vi.nav.admin.users, icon: Users },
    { to: '/admin/games', label: vi.nav.admin.games, icon: Gamepad2 },
    { to: '/admin/logs', label: vi.nav.admin.logs, icon: ScrollText },
  ],
};
