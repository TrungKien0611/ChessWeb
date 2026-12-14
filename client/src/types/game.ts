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
  | 'agreement'
  | 'abandoned'
  | 'cancelled'; // admin hủy ván
export type EngineLevel = 'easy' | 'medium' | 'hard';
export interface EngineInfo {
  color: Color; // màu của máy
  level: EngineLevel;
  name: string; // "Stockfish (Dễ)"
}
export type GameResult = '1-0' | '0-1' | '1/2-1/2';
export interface EloSide {
  before: number;
  after: number;
  delta: number;
}
/** Thay đổi Elo của hai bên sau ván xếp hạng; null với ván không xếp hạng. */
export interface EloChange {
  white: EloSide;
  black: EloSide;
}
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
export interface PveStartPayload {
  level: EngineLevel;
  color: Color | 'random';
  timeControl: TimeControl;
}
export interface RoomJoinPayload {
  code: string;
}
export interface GameRejoinPayload {
  gameId?: number; // bỏ trống thì server dùng ván hiện tại của người chơi
}
export interface QueueJoinPayload {
  timeControl: TimeControl;
}
export interface QueueJoinResult {
  timeControl: TimeControl;
  matched: boolean; // true nếu ghép được ngay (game:start sẽ tới)
}
export interface QueueWaiting {
  timeControl: TimeControl;
  serverTime: number;
}
export interface QueueLeft {
  timeControl: TimeControl;
  reason: 'left' | 'offline' | 'error';
}
export interface ChatSendPayload {
  gameId: number;
  text: string;
}
export interface ChatMessage {
  gameId: number;
  from: { id: number; username: string };
  text: string;
  at: number; // giờ server (ms)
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
/** Payload của game:start và game:state (GameState trong docs/events.md mục 5). */
export interface GameStart {
  gameId: number;
  roomCode?: string | null; // chỉ có khi status là WAITING
  mode: 'PVP' | 'PVE';
  engine?: EngineInfo | null; // chỉ ván đấu máy; bên của máy có players.<màu> = null
  status: 'WAITING' | 'ACTIVE' | 'FINISHED' | 'ABORTED';
  result?: GameResult | null;
  reason?: GameOverReason | null;
  opponentOnline?: boolean;
  chat?: ChatMessage[]; // tối đa 50 tin gần nhất
  abandonTimeoutMs?: number; // tổng thời gian chờ trước khi xử thua do bỏ ván
  opponentGraceMsLeft?: number | null; // còn bao lâu trước khi đối thủ offline bị xử thua
  color: Color; // màu của người nhận
  fen: string;
  moves: MoveInfo[];
  turn: Turn;
  clocks: Clocks | null; // null khi chưa có đồng hồ
  drawOfferBy?: Color | null;
  players: { white: PublicPlayer | null; black: PublicPlayer | null };
  timeControl: TimeControl;
  rated: boolean;
  elo?: EloChange | null; // chỉ có khi ván đã kết thúc và xếp hạng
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
  result: GameResult | null; // null khi ván bị hủy
  reason: GameOverReason;
  winner: Color | null; // null = hòa
  clocks: Clocks | null;
  elo: EloChange | null;
  serverTime: number;
}
export interface DrawOffered {
  gameId: number;
  by: Color; // bên xin hòa
}
/** Ván đấu máy bị hủy vì Stockfish lỗi (không có kết quả). */
export interface GameAborted {
  gameId: number;
  code: string;
  message: string;
  serverTime: number;
}
export interface DrawDeclined {
  gameId: number;
  by: Color; // bên từ chối
}
export interface DrawCancelled {
  gameId: number;
}
export type GameState = GameStart;
export interface OpponentPresence {
  gameId: number;
  online: boolean;
  graceMs?: number; // chỉ khi online = false
  serverTime: number;
}
