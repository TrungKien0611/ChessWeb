import { ChevronRight, Menu } from 'lucide-react';
import type { LayoutKind } from '../../app/navigation';
import { vi } from '../../i18n/vi';
import { UserMenu } from './UserMenu';
import { ConnectionStatus } from '../ui/ConnectionStatus';

export function Topbar({ root, page, kind, onMenu }: { root: string; page: string; kind: LayoutKind; onMenu: () => void }) {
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
        <UserMenu kind={kind} compact />
      </div>
    </header>
  );
}
