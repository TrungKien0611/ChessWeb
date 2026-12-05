import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import type { LayoutKind, NavItem } from '../../app/navigation';
import { Avatar } from '../ui/Avatar';
import { BrandMark } from '../ui/BrandMark';

interface Props {
  items: NavItem[];
  kind: LayoutKind;
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ items, kind, open, onClose }: Props) {
  const { user } = useAuth();
  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={onClose} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col bg-moss text-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 px-5 py-6">
          <BrandMark className="bg-white/10" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold uppercase tracking-[0.28em]">{vi.auth.brand}</p>
            <p className="truncate text-xs text-white/60">{vi.layout.tagline}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={vi.layout.closeMenu} className="text-white/70 lg:hidden">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>

        {user && (
          <div className="flex items-center gap-3 border-t border-white/10 p-4">
            <Avatar name={user.username} size={40} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user.username}</p>
              <p className="text-xs text-white/60">{kind === 'admin' ? vi.layout.adminRole : `${vi.layout.elo} ${user.elo}`}</p>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
