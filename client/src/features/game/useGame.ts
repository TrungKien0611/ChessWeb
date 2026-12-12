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
  onDrawOffered,
  onGameOver,
  onMoveOk,
  onMoveRejected,
  resignGame,
  sendMove,
} from '../../socket/gameApi';
import type { Color, GameOverReason, GameStart, MoveInfo, PromotionPiece, Turn } from '../../types/game';
import { gameStore } from './gameStore';
import { makeClock } from './useClock';
import type { ClockState } from './useClock';

export interface GameOver {
  reason: GameOverReason;
  winner: Color | null; // null = hòa
}

const turnColor = (t: Turn): Color => (t === 'w' ? 'white' : 'black');

interface View {
  start: GameStart; // thông tin cố định: người chơi, màu của mình, bộ thời gian
  fen: string; // thế cờ chuẩn của server
  moves: MoveInfo[];
  turn: Turn;
  over: GameOver | null;
  clock: ClockState | null;
  draw: Color | null; // bên đang xin hòa
  notice: string | null; // thông báo ngắn, ví dụ đối thủ từ chối hòa
}

interface Pending {
  from: string;
  to: string;
  fen: string; // thế cờ lạc quan, chỉ để hiển thị cho tới khi server trả lời
}

const initial = (gameId: number): View | null => {
  const s = gameStore.getStart(gameId);
  return s
    ? { start: s, fen: s.fen, moves: s.moves, turn: s.turn, over: null, clock: makeClock(s.clocks, s.serverTime, turnColor(s.turn)), draw: s.drawOfferBy ?? null, notice: null }
    : null;
};

export function useGame(gameId: number) {
  const { socket } = useSocket();
  const [view, setView] = useState<View | null>(() => initial(gameId));
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!socket) return;
    const offOk = onMoveOk(socket, (p) => {
      if (p.gameId !== gameId) return;
      setPending(null);
      setError(null);
      setView((v) => {
        if (!v || p.ply <= v.moves.length) return v; // bỏ qua sự kiện đã nhận
        const over: GameOver | null = p.isGameOver
          ? { reason: p.gameOverReason ?? 'checkmate', winner: p.gameOverReason === 'checkmate' ? (p.turn === 'w' ? 'black' : 'white') : null }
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
        };
      });
    });
    const offOver = onGameOver(socket, (p) => {
      if (p.gameId !== gameId) return;
      setPending(null);
      setView((v) =>
        v
          ? { ...v, over: { reason: p.reason, winner: p.winner }, clock: makeClock(p.clocks, p.serverTime, null) ?? (v.clock && { ...v.clock, running: null }), draw: null, notice: null }
          : v,
      );
    });
    const offDrawOffered = onDrawOffered(socket, (p) => {
      if (p.gameId === gameId) setView((v) => (v ? { ...v, draw: p.by, notice: null } : v));
    });
    const offDrawDeclined = onDrawDeclined(socket, (p) => {
      if (p.gameId === gameId) setView((v) => (v ? { ...v, draw: null, notice: p.by !== v.start.color ? vi.game.drawOffer.declined : null } : v));
    });
    const offDrawCancelled = onDrawCancelled(socket, (p) => {
      if (p.gameId === gameId) setView((v) => (v ? { ...v, draw: null } : v));
    });
    const offRejected = onMoveRejected(socket, (p) => {
      if (p.gameId !== gameId) return;
      setPending(null); // hoàn lại thế cờ theo FEN của server
      setView((v) => (v ? { ...v, fen: p.fen } : v));
      setError(vi.game.errors[p.code] ?? p.reason ?? vi.errors.generic);
    });
    return () => {
      offOk();
      offRejected();
      offOver();
      offDrawOffered();
      offDrawDeclined();
      offDrawCancelled();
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

  const myColor = view?.start.color ?? null;
  const myTurn = !!view && !view.over && !pending && view.turn === (myColor === 'white' ? 'w' : 'b');

  return {
    view,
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
