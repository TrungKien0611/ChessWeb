import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConnectionStatus } from '../../components/ui/ConnectionStatus';
import { useAuth } from '../../hooks/useAuth';

export default function LobbyPage() {
  const { user, logout } = useAuth();
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Card className="w-full max-w-sm text-center">
        <h1 className="text-2xl font-bold text-slate-800">Xin chào, {user?.username}</h1>
        <p className="mt-2 text-slate-600">
          Vai trò: {user?.role} · Elo: {user?.elo}
        </p>
        <div className="mt-3">
          <ConnectionStatus />
        </div>
        <p className="mt-2 text-sm text-slate-400">Sảnh chơi sẽ làm ở bước sau.</p>
        <Button onClick={logout} className="mt-4">
          Đăng xuất
        </Button>
      </Card>
    </main>
  );
}