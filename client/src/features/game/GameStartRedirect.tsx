import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocket } from '../../hooks/useSocket';
import { onGameStart, onSocketDisconnect } from '../../socket/gameApi';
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
    // Mất kết nối thì server đã hủy phòng đang chờ, nên bỏ trạng thái "đang chờ" ở client
    const offDisconnect = onSocketDisconnect(socket, () => gameStore.setWaiting(null));
    return () => {
      offStart();
      offDisconnect();
    };
  }, [socket]);

  return null;
}
