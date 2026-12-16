import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { NAV } from '../../app/navigation';
import type { LayoutKind } from '../../app/navigation';
import { GameStartRedirect } from '../../features/game/GameStartRedirect';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppLayout({ kind }: { kind: LayoutKind }) {
  const [open, setOpen] = useState(false);
  const pathname = useLocation().pathname.replace(/\/$/, '');
  const { refresh } = useAuth();
  const items = NAV[kind];
  useEffect(() => {
    if (kind === 'player') void refresh(); // Elo ở thanh bên luôn mới sau mỗi lần chuyển trang
  }, [kind, pathname, refresh]);
  const onGame = kind === 'player' && pathname.startsWith('/app/game');
  const onReplay = kind === 'player' && /^\/app\/games\/[^/]+\/replay$/.test(pathname);
  const onSettings = pathname === `/${kind === 'admin' ? 'admin' : 'app'}/settings`;
  const current = items.find((i) => (i.end ? pathname === i.to : pathname.startsWith(i.to))) ?? items[0];

  return (
    <div className="flex min-h-screen bg-cream font-sans">
      {kind === 'player' && <GameStartRedirect />}
      <Sidebar items={items} kind={kind} open={open} onClose={() => setOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar root={vi.layout.roleLabel[kind]} kind={kind} page={onSettings ? vi.settings.title : onReplay ? vi.replay.title : onGame ? vi.game.title : current.label} onMenu={() => setOpen(true)} />
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
