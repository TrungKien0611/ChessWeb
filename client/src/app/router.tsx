import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { useAuth } from '../hooks/useAuth';
import AdminOverviewPage from '../features/admin/AdminOverviewPage';
import GamesPage from '../features/admin/GamesPage';
import LogsPage from '../features/admin/LogsPage';
import UsersPage from '../features/admin/UsersPage';
import AuthPage from '../features/auth/AuthPage';
import GamePage from '../features/game/GamePage';
import AnalysisPage from '../features/game/AnalysisPage';
import ReplayPage from '../features/game/ReplayPage';
import DashboardPage from '../features/player/DashboardPage';
import HistoryPage from '../features/player/HistoryPage';
import LeaderboardPage from '../features/player/LeaderboardPage';
import MatchmakingPage from '../features/player/MatchmakingPage';
import ProfilePage from '../features/player/ProfilePage';
import SettingsPage from '../features/player/SettingsPage';
import TournamentsPage from '../features/player/TournamentsPage';
import NotFoundPage from './NotFoundPage';
import { GuestOnly, RequireAuth } from './RequireAuth';
import { homePath } from './navigation';

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePath(user!.role)} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route path="/register" element={<AuthPage key="register" mode="register" />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route path="/" element={<HomeRedirect />} />
      </Route>

      <Route path="/app" element={<RequireAuth roles={['PLAYER']} />}>
        <Route element={<AppLayout kind="player" />}>
          <Route index element={<DashboardPage />} />
          <Route path="matchmaking" element={<MatchmakingPage />} />
          <Route path="game/:gameId" element={<GamePage />} />
          <Route path="games/:id/replay" element={<ReplayPage />} />
          <Route path="games/:id/analysis" element={<AnalysisPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="leaderboard" element={<LeaderboardPage />} />
          <Route path="tournaments" element={<TournamentsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="profile/:id" element={<ProfilePage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="/admin" element={<RequireAuth roles={['ADMIN']} />}>
        <Route element={<AppLayout kind="admin" />}>
          <Route index element={<AdminOverviewPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="games" element={<GamesPage />} />
          <Route path="logs" element={<LogsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
