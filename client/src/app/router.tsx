import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from './RequireAuth';
import AuthPage from '../features/auth/AuthPage';
import LobbyPage from '../features/lobby/LobbyPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route path="/register" element={<AuthPage key="register" mode="register" />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/" element={<LobbyPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}