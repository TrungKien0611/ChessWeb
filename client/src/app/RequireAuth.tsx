import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { vi } from '../i18n/vi';
import type { Role } from '../types';
import { homePath } from './navigation';

export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-8 text-center text-stone-500">{vi.errors.loading}</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homePath(user.role)} replace />;
  return <Outlet />;
}

export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-8 text-center text-stone-500">{vi.errors.loading}</p>;
  if (user) return <Navigate to={homePath(user.role)} replace />;
  return <Outlet />;
}
