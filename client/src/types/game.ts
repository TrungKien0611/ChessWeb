// Kiểu dữ liệu sự kiện Socket.IO của ván cờ. Khớp Zod schema trong server/src/realtime/events.ts và docs/events.md.

export type Color = 'white' | 'black';
export type Turn = 'w' | 'b';
export type TimeControl = '3+2' | '5+0' | '10+0';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type GameOverReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold'
  | 'fifty_move'
  | 'timeout'
  | 'resign'
  | 'agreement';
export type GameResult = '1-0' | '0-1' | '1/2-1/2';
export interface Clocks {
  white: number; // mili giây còn lại
  black: number;
}

export type Ack<T = unknown> = { ok: true; data?: T } | { ok: false; error: { code: string; message: string } };

// ---- Client -> Server ----
export interface RoomCreatePayload {
  timeControl: TimeControl;
  color: Color | 'random';
  rated: boolean;
}
export interface RoomCreateResult {
  gameId: number;
  code: string;
}
export interface RoomJoinPayload {
  code: string;
}
export interface GameIdPayload {
  gameId: number; // dùng cho game:resign, game:offer_draw, game:accept_draw, game:decline_draw
}
export interface GameMovePayload {
  gameId: number;
  from: string;
  to: string;
  promotion?: PromotionPiece;
}

// ---- Server -> Client ----
export interface PublicPlayer {
  id: number;
  username: string;
  elo: number;
}
export interface MoveInfo {
  ply: number;
  san: string;
  uci: string;
}
/** Payload của game:start (cũng là dạng GameState trong docs/events.md mục 5). */
export interface GameStart {
  gameId: number;
  mode: 'PVP';
  status: 'WAITING' | 'ACTIVE' | 'FINISHED';
  color: Color; // màu của người nhận
  fen: string;
  moves: MoveInfo[];
  turn: Turn;
  clocks: Clocks | null; // null khi chưa có đồng hồ
  drawOfferBy?: Color | null;
  players: { white: PublicPlayer | null; black: PublicPlayer | null };
  timeControl: TimeControl;
  rated: boolean;
  serverTime: number;
}
export interface GameMoveOk {
  gameId: number;
  ply: number;
  san: string;
  uci: string;
  fen: string;
  turn: Turn; // lượt của bên kế tiếp
  clocks: Clocks | null;
  isCheck: boolean;
  isGameOver: boolean;
  gameOverReason?: GameOverReason;
  serverTime: number;
}
export interface GameMoveRejected {
  gameId: number;
  fen: string; // thế cờ hiện tại của server
  code: string;
  reason: string;
}
export interface GameOverPayload {
  gameId: number;
  result: GameResult;
  reason: GameOverReason;
  winner: Color | null; // null = hòa
  clocks: Clocks | null;
  serverTime: number;
}
export interface DrawOffered {
  gameId: number;
  by: Color; // bên xin hòa
}
export interface DrawDeclined {
  gameId: number;
  by: Color; // bên từ chối
}
export interface DrawCancelled {
  gameId: number;
}
