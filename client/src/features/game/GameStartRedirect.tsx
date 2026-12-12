import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocket } from '../../hooks/useSocket';
import { onGameStart, onGameState, onSocketDisconnect } from '../../socket/gameApi';
import { gameStore } from './gameStore';

/** Luôn gắn trong layout người chơi: nhận game:start ở bất kỳ trang nào thì chuyển sang trang ván. */
export function GameStartRedirect() {
  const { socket } = useSocket();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => () => gameStore.reset(), []);

  useEffect(() => {
    if (!socket) return;
    const offStart = onGameStart(socket, (start) => {
      gameStore.saveStart(start);
      navigateRef.current(`/app/game/${start.gameId}`);
    });
    // Server gửi game:state mỗi khi socket kết nối mà người chơi đang có ván/phòng (F5 ở trang nào cũng khôi phục được)
    const offState = onGameState(socket, (s) => {
      if (s.status === 'ACTIVE') {
        gameStore.saveStart(s);
        const path = `/app/game/${s.gameId}`;
        if (window.location.pathname !== path) navigateRef.current(path);
      } else if (s.status === 'WAITING' && s.roomCode) {
        gameStore.setWaiting({ gameId: s.gameId, code: s.roomCode });
      }
    });
    // Mất kết nối thì ẩn khung "đang chờ"; nếu phòng còn (server giữ phòng một lúc) thì game:state khi nối lại sẽ hiện lại
    const offDisconnect = onSocketDisconnect(socket, () => gameStore.setWaiting(null));
    return () => {
      offStart();
      offState();
      offDisconnect();
    };
  }, [socket]);

  return null;
}
