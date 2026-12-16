import { LogOut, Settings, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { LayoutKind } from '../../app/navigation';
import { useAuth } from '../../hooks/useAuth';
import { vi } from '../../i18n/vi';
import { Avatar } from '../ui/Avatar';

interface Props {
  kind: LayoutKind;
  compact?: boolean; // chỉ hiện avatar (Topbar)
  up?: boolean; // mở menu lên trên (Sidebar)
}

export function UserMenu({ kind, compact = false, up = false }: Props) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!user) return null;

  const close = (focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  };
  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') return setOpen(false);
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const items = Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  const itemClass = 'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-stone-700 hover:bg-stone-100 focus:bg-stone-100 focus:outline-none';
  const settingsPath = kind === 'admin' ? '/admin/settings' : '/app/settings';

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={compact ? vi.userMenu.open : undefined}
        onClick={() => setOpen((o) => !o)}
        className={
          compact
            ? 'rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2'
            : 'flex w-full items-center gap-3 rounded-lg p-1.5 text-left hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60'
        }
      >
        <Avatar name={user.username} size={compact ? 36 : 40} />
        {!compact && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{user.username}</span>
            <span className="block text-xs text-white/60">{kind === 'admin' ? vi.layout.adminRole : `${vi.layout.elo} ${user.elo}`}</span>
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={user.username}
          className={`absolute z-50 w-64 rounded-xl border border-stone-200 bg-white p-2 text-stone-900 shadow-lg ${
            up ? 'bottom-full left-0 mb-2' : 'right-0 top-full mt-2'
          }`}
        >
          <div className="border-b border-stone-100 px-3 pb-2 pt-1">
            <p className="truncate text-sm font-semibold">{user.username}</p>
            <p className="truncate text-xs text-stone-500">{user.email}</p>
            {kind === 'player' && <p className="mt-0.5 text-xs text-stone-500">{`${vi.layout.elo} ${user.elo}`}</p>}
          </div>
          <div className="pt-1">
            {kind === 'player' && (
              <button type="button" role="menuitem" className={itemClass} onClick={() => go('/app/profile')}>
                <UserRound size={16} />
                {vi.userMenu.profile}
              </button>
            )}
            <button type="button" role="menuitem" className={itemClass} onClick={() => go(settingsPath)}>
              <Settings size={16} />
              {vi.userMenu.settings}
            </button>
            <button type="button" role="menuitem" className={`${itemClass} text-red-700`} onClick={logout}>
              <LogOut size={16} />
              {vi.userMenu.logout}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
