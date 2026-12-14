import type { Socket } from 'socket.io-client';
import type {
  Ack,
  ChatMessage,
  ChatSendPayload,
  DrawCancelled,
  DrawDeclined,
  DrawOffered,
  GameIdPayload,
  GameMoveOk,
  GameMovePayload,
  GameMoveRejected,
  GameAborted,
  GameRejoinPayload,
  PveStartPayload,
  GameState,
  OpponentPresence,
  QueueJoinPayload,
  QueueJoinResult,
  QueueLeft,
  QueueWaiting,
  TimeControl,
  GameOverPayload,
  GameStart,
  RoomCreatePayload,
  RoomCreateResult,
  RoomJoinPayload,
} from '../types/game';

// Mọi lệnh gọi socket của ván cờ nằm ở file này; component chỉ gọi các hàm bên dưới.

const ACK_TIMEOUT_MS = 5000;

const fail = (code: string): Ack<never> => ({ ok: false, error: { code, message: code } });

const request = <T>(socket: Socket | null, event: string, payload: unknown): Promise<Ack<T>> =>
  new Promise((resolve) => {
    if (!socket?.connected) return resolve(fail('NOT_CONNECTED'));
    socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err: Error | null, ack: Ack<T>) => resolve(err ? fail('TIMEOUT') : ack));
  });

// Đăng ký lắng nghe; hàm trả về dùng để gỡ đúng listener này (không đụng listener của nơi khác).
const listen = <T>(socket: Socket, event: string, handler: (payload: T) => void): (() => void) => {
  socket.on(event, handler as (...args: unknown[]) => void);
  return () => {
    socket.off(event, handler as (...args: unknown[]) => void);
  };
};

// ---- Gửi lên server ----
export const createRoom = (socket: Socket | null, payload: RoomCreatePayload) => request<RoomCreateResult>(socket, 'room:create', payload);

export const joinRoom = (socket: Socket | null, payload: RoomJoinPayload) => request<{ gameId: number }>(socket, 'room:join', payload);

/** Bắt đầu ván đấu máy (ACTIVE ngay). Thành công thì server phát game:start. */
export const startEngineGame = (socket: Socket | null, payload: PveStartPayload) => request<{ gameId: number }>(socket, 'pve:start', payload);

export const sendMove = (socket: Socket | null, payload: GameMovePayload) => request<{ ply: number }>(socket, 'game:move', payload);

export const resignGame = (socket: Socket | null, gameId: number) => request<void>(socket, 'game:resign', { gameId } satisfies GameIdPayload);
export const offerDraw = (socket: Socket | null, gameId: number) => request<void>(socket, 'game:offer_draw', { gameId } satisfies GameIdPayload);
export const acceptDraw = (socket: Socket | null, gameId: number) => request<void>(socket, 'game:accept_draw', { gameId } satisfies GameIdPayload);
export const declineDraw = (socket: Socket | null, gameId: number) => request<void>(socket, 'game:decline_draw', { gameId } satisfies GameIdPayload);

/** Hủy phòng đang chờ của mình (server giữ phòng một lúc sau khi mất kết nối nên không thể hủy bằng cách ngắt socket). */
export const cancelWaitingRoom = (socket: Socket | null) => request<void>(socket, 'room:cancel', {});

/** Vào hàng chờ ghép nhanh. Ghép được thì server phát game:start cho cả hai; chưa thì phát queue:waiting. */
export const joinQueue = (socket: Socket | null, timeControl: TimeControl) =>
  request<QueueJoinResult>(socket, 'queue:join', { timeControl } satisfies QueueJoinPayload);
export const leaveQueue = (socket: Socket | null) => request<{ left: boolean }>(socket, 'queue:leave', {});

/** Gửi tin chat trong ván. Tin đã gửi quay lại qua chat:message (cả người gửi cũng nhận). */
export const sendChat = (socket: Socket | null, gameId: number, text: string) =>
  request<{ at: number }>(socket, 'chat:send', { gameId, text } satisfies ChatSendPayload);

/** Vào lại ván: server trả GameState trong ack (và phát game:state). Không truyền gameId = ván hiện tại của mình. */
export const rejoinGame = (socket: Socket | null, gameId?: number) =>
  request<GameState>(socket, 'game:rejoin', (gameId === undefined ? {} : { gameId }) satisfies GameRejoinPayload);

// ---- Nhận từ server ----
export const onGameStart = (socket: Socket, handler: (p: GameStart) => void) => listen(socket, 'game:start', handler);
export const onMoveOk = (socket: Socket, handler: (p: GameMoveOk) => void) => listen(socket, 'game:move_ok', handler);
export const onMoveRejected = (socket: Socket, handler: (p: GameMoveRejected) => void) => listen(socket, 'game:move_rejected', handler);
export const onGameOver = (socket: Socket, handler: (p: GameOverPayload) => void) => listen(socket, 'game:over', handler);
export const onDrawOffered = (socket: Socket, handler: (p: DrawOffered) => void) => listen(socket, 'game:draw_offered', handler);
export const onDrawDeclined = (socket: Socket, handler: (p: DrawDeclined) => void) => listen(socket, 'game:draw_declined', handler);
export const onDrawCancelled = (socket: Socket, handler: (p: DrawCancelled) => void) => listen(socket, 'game:draw_cancelled', handler);
export const onGameAborted = (socket: Socket, handler: (p: GameAborted) => void) => listen(socket, 'game:aborted', handler);
export const onGameState = (socket: Socket, handler: (p: GameState) => void) => listen(socket, 'game:state', handler);
export const onOpponentPresence = (socket: Socket, handler: (p: OpponentPresence) => void) => listen(socket, 'opponent:presence', handler);
export const onQueueWaiting = (socket: Socket, handler: (p: QueueWaiting) => void) => listen(socket, 'queue:waiting', handler);
export const onQueueLeft = (socket: Socket, handler: (p: QueueLeft) => void) => listen(socket, 'queue:left', handler);
export const onChatMessage = (socket: Socket, handler: (p: ChatMessage) => void) => listen(socket, 'chat:message', handler);
export const onSocketConnect = (socket: Socket, handler: () => void) => listen(socket, 'connect', handler);
export const onSocketDisconnect = (socket: Socket, handler: () => void) => listen(socket, 'disconnect', handler);

/** Đổi lỗi của ack thành câu tiếng Việt; mã không có trong bảng thì dùng thông báo server gửi (đã là tiếng Việt). */
export const ackErrorMessage = (error: { code: string; message: string }, table: Record<string, string>, fallback: string): string =>
  table[error.code] ?? (error.message && error.message !== error.code ? error.message : fallback);
