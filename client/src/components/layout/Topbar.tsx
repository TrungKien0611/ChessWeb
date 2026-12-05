import { ChevronRight, LogOut, Menu } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { Button } from '../ui/Button';
import { ConnectionStatus } from '../ui/ConnectionStatus';

export function Topbar({ root, page, onMenu }: { root: string; page: string; onMenu: () => void }) {
  const { logout } = useAuth();
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-stone-200 bg-paper/90 px-4 backdrop-blur lg:px-8">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onMenu} aria-label={vi.layout.openMenu} className="text-stone-700 lg:hidden">
          <Menu size={22} />
        </button>
        <nav className="flex items-center gap-1.5 text-sm">
          <span className="text-stone-500">{root}</span>
          <ChevronRight size={14} className="text-stone-400" />
          <span className="font-semibold text-stone-900">{page}</span>
        </nav>
      </div>
      <div className="flex items-center gap-4">
        <ConnectionStatus className="hidden sm:flex" />
        <Button variant="outline" size="sm" onClick={logout}>
          <LogOut size={14} />
          {vi.layout.logout}
        </Button>
      </div>
    </header>
  );
}
