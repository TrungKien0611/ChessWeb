import { Chess } from 'chess.js';
import { useCallback, useEffect, useState } from 'react';
import { useSocket } from '../../hooks/useSocket';
import { vi } from '../../i18n/vi';
import {
  ackErrorMessage,
  acceptDraw,
  declineDraw,
  offerDraw,
  onDrawCancelled,
  onDrawDeclined,
  onGameAborted,
  onDrawOffered,
  onGameOver,
  onChatMessage,
  onGameState,
  onMoveOk,
  onMoveRejected,
  onOpponentPresence,
  onSocketConnect,
  onSocketDisconnect,
  rejoinGame,
  resignGame,
  sendChat,
  sendMove,
} from '../../socket/gameApi';
import type { ChatMessage, Color, EloChange, GameOverReason, GameResult, GameStart, MoveInfo, PromotionPiece, Turn } from '../../types/game';
import { gameStore } from './gameStore';
import { makeClock } from './useClock';
import type { ClockState } from './useClock';

export interface GameOver {
  reason: GameOverReason;
  winner: Color | null; // null = hòa
  elo: EloChange | null; // null: ván không xếp hạng (hoặc chưa có)
}

const turnColor = (t: Turn): Color => (t === 'w' ? 'white' : 'black');

/** Đối thủ online/offline. `deadline` là giờ máy khi họ bị xử thua nếu chưa quay lại. */
export interface Presence {
  online: boolean;
  deadline: number | null;
  totalSec: number;
}

interface View {
  start: GameStart; // thông tin cố định: người chơi, màu của mình, bộ thời gian
  fen: string; // thế cờ chuẩn của server
  moves: MoveInfo[];
  turn: Turn;
  over: GameOver | null;
  clock: ClockState | null;
  draw: Color | null; // bên đang xin hòa
  notice: string | null; // thông báo ngắn, ví dụ đối thủ từ chối hòa
  presence: Presence;
  chat: ChatMessage[];
}

interface Pending {
  from: string;
  to: string;
  fen: string; // thế cờ lạc quan, chỉ để hiển thị cho tới khi server trả lời
}

const winnerOf = (r: GameResult | null | undefined): Color | null => (r === '1-0' ? 'white' : r === '0-1' ? 'black' : null);

const offlinePresence = (leftMs: number, totalMs: number): Presence => ({ online: false, deadline: Date.now() + leftMs, totalSec: Math.round(totalMs / 1000) });
const ONLINE: Presence = { online: true, deadline: null, totalSec: 0 };

/** Dựng toàn bộ giao diện ván từ GameState của server (game:start, game:state, ack của game:rejoin). */
const viewFrom = (s: GameStart): View => {
  const over: GameOver | null = s.status === 'FINISHED' && s.reason ? { reason: s.reason, winner: winnerOf(s.result), elo: s.elo ?? null } : null;
  const left = s.opponentGraceMsLeft ?? 0;
  return {
    start: s,
    fen: s.fen,
    moves: s.moves,
    turn: s.turn,
    over,
    clock: makeClock(s.clocks, s.serverTime, over || s.status !== 'ACTIVE' ? null : turnColor(s.turn)),
    draw: over ? null : (s.drawOfferBy ?? null),
    notice: null,
    presence: s.opponentOnline === false && !over ? offlinePresence(left, s.abandonTimeoutMs ?? left) : ONLINE,
    chat: s.chat ?? [],
  };
};

const initial = (gameId: number): View | null => {
  const s = gameStore.getStart(gameId);
  return s ? viewFrom(s) : null;
};

export function useGame(gameId: number) {
  const { socket } = useSocket();
  const [view, setView] = useState<View | null>(() => initial(gameId));
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aborted, setAborted] = useState<string | null>(null); // ván đấu máy bị hủy vì engine lỗi
  const [missing, setMissing] = useState(false); // game:rejoin báo ván không tồn tại hoặc không thuộc mình

  useEffect(() => {
    if (!socket) return;
    // Trạng thái đầy đủ từ server là nguồn sự thật: thay toàn bộ giao diện, bỏ nước đi lạc quan đang chờ
    const apply = (s: GameStart) => {
      if (s.gameId !== gameId || s.status === 'WAITING') return;
      setPending(null);
      setError(null);
      setMissing(false);
      setView(viewFrom(s));
    };
    const sync = async () => {
      const ack = await rejoinGame(socket, gameId);
      if (ack.ok && ack.data) apply(ack.data);
      else if (!ack.ok && (ack.error.code === 'NOT_FOUND' || ack.error.code === 'NOT_YOUR_GAME')) setMissing(true);
    };
    if (socket.connected) void sync(); // F5 hoặc mở lại trang: lấy lại ván từ server
    const offConnect = onSocketConnect(socket, () => void sync()); // kết nối lại: tự vào lại ván
    const offDisconnect = onSocketDisconnect(socket, () => setPending(null)); // nước lạc quan chưa chắc đã tới server
    const offState = onGameState(socket, apply);
    const offPresence = onOpponentPresence(socket, (p) => {
      if (p.gameId !== gameId) return;
      setView((v) => (v ? { ...v, presence: p.online ? ONLINE : offlinePresence(p.graceMs ?? 0, p.graceMs ?? 0) } : v));
    });
    const offChat = onChatMessage(socket, (m) => {
      if (m.gameId !== gameId) return;
      setView((v) => (v && !v.chat.some((x) => x.at === m.at && x.from.id === m.from.id && x.text === m.text) ? { ...v, chat: [...v.chat, m] } : v));
    });
    const offOk = onMoveOk(socket, (p) => {
      if (p.gameId !== gameId) return;
      setPending(null);
      setError(null);
      setView((v) => {
        if (!v || p.ply <= v.moves.length) return v; // bỏ qua sự kiện đã nhận
        const over: GameOver | null = p.isGameOver
          ? { reason: p.gameOverReason ?? 'checkmate', winner: p.gameOverReason === 'checkmate' ? (p.turn === 'w' ? 'black' : 'white') : null, elo: null }
          : null;
        return {
          ...v,
          fen: p.fen,
          turn: p.turn,
          moves: [...v.moves, { ply: p.ply, san: p.san, uci: p.uci }],
          over,
          clock: makeClock(p.clocks, p.serverTime, over ? null : turnColor(p.turn)),
          draw: null, // có nước đi thì lời xin hòa tự hủy
          notice: null,
          presence: v.presence,
        };
      });
    });
    const offOver = onGameOver(socket, (p) => {
      if (p.gameId !== gameId) return;
      setPending(null);
      setView((v) =>
        v
          ? { ...v, over: { reason: p.reason, winner: p.winner, elo: p.elo ?? null }, clock: makeClock(p.clocks, p.serverTime, null) ?? (v.clock && { ...v.clock, running: null }), draw: null, notice: null, presence: ONLINE }
          : v,
      );
    });
    const offDrawOffered = onDrawOffered(socket, (p) => {
      if (p.gameId === gameId) setView((v) => (v ? { ...v, draw: p.by, notice: null } : v));
    });
    const offDrawDeclined = onDrawDeclined(socket, (p) => {
      if (p.gameId === gameId) setView((v) => (v ? { ...v, draw: null, notice: p.by !== v.start.color ? (v.start.engine ? vi.game.drawOffer.declinedByEngine : vi.game.drawOffer.declined) : null } : v));
    });
    const offDrawCancelled = onDrawCancelled(socket, (p) => {
      if (p.gameId === gameId) setView((v) => (v ? { ...v, draw: null } : v));
    });
    const offAborted = onGameAborted(socket, (p) => {
      if (p.gameId !== gameId) return;
      setPending(null);
      setAborted(p.message || vi.game.aborted.message);
    });
    const offRejected = onMoveRejected(socket, (p) => {
      if (p.gameId !== gameId) return;
      setPending(null); // hoàn lại thế cờ theo FEN của server
      setView((v) => (v ? { ...v, fen: p.fen } : v));
      setError(vi.game.errors[p.code] ?? p.reason ?? vi.errors.generic);
    });
    return () => {
      offConnect();
      offDisconnect();
      offState();
      offPresence();
      offChat();
      offOk();
      offRejected();
      offOver();
      offDrawOffered();
      offDrawDeclined();
      offDrawCancelled();
      offAborted();
    };
  }, [socket, gameId]);

  const submitMove = useCallback(
    async (from: string, to: string, promotion?: PromotionPiece) => {
      if (!view) return;
      let fen: string;
      try {
        const chess = new Chess(view.fen);
        chess.move({ from, to, promotion });
        fen = chess.fen();
      } catch {
        return; // nước không hợp lệ ở client: không gửi
      }
      setError(null);
      setPending({ from, to, fen });
      const ack = await sendMove(socket, { gameId, from, to, promotion });
      if (!ack.ok) {
        setPending(null);
        setError(ackErrorMessage(ack.error, vi.game.errors, vi.errors.generic));
      }
    },
    [socket, gameId, view],
  );

  // Đầu hàng / xin hòa / trả lời hòa: server phát lại sự kiện cho cả hai bên nên UI chỉ cập nhật theo sự kiện đó
  const call = useCallback(
    async (fn: typeof resignGame) => {
      setError(null);
      const ack = await fn(socket, gameId);
      if (!ack.ok) setError(ackErrorMessage(ack.error, vi.game.errors, vi.errors.generic));
    },
    [socket, gameId],
  );

  const say = useCallback(
    async (text: string): Promise<string | null> => {
      const ack = await sendChat(socket, gameId, text);
      return ack.ok ? null : ackErrorMessage(ack.error, vi.game.errors, vi.errors.generic);
    },
    [socket, gameId],
  );

  const myColor = view?.start.color ?? null;
  const myTurn = !!view && !view.over && !pending && view.turn === (myColor === 'white' ? 'w' : 'b');

  return {
    view,
    aborted,
    missing,
    say,
    pending,
    error,
    myTurn,
    submitMove,
    resign: () => call(resignGame),
    offerDraw: () => call(offerDraw),
    acceptDraw: () => call(acceptDraw),
    declineDraw: () => call(declineDraw),
    clearError: () => setError(null),
  };
}
