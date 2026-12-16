import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { engineName } from './engineLevels';
import type { EngineLevel } from './engineLevels';
import { GameError } from './errors';
import { parseTimeControl } from './timeControls';
import type { TimeControl } from './timeControls';

export type { TimeControl };
export type Color = 'white' | 'black';
export type GameStatus = 'WAITING' | 'ACTIVE' | 'FINISHED' | 'ABORTED'; // ABORTED: ván bị hủy (lỗi engine), không có kết quả
export type Promotion = 'q' | 'r' | 'b' | 'n';
/** Lý do kết thúc ngay sau một nước đi (do chess.js phát hiện). */
export type GameOverReason = 'checkmate' | 'stalemate' | 'insufficient_material' | 'threefold' | 'fifty_move';
/** Mọi lý do kết thúc ván; trùng với games.end_reason trong CSDL. */
export type EndReason = GameOverReason | 'timeout' | 'resign' | 'agreement' | 'abandoned';
export type ResultCode = '1-0' | '0-1' | '1/2-1/2';

export interface GameEnd {
  result: ResultCode;
  reason: EndReason;
  winner: Color | null;
}

export interface Clocks {
  white: number;
  black: number;
}

export interface Player {
  userId: number;
  username: string;
  elo: number;
}

export interface MoveRecord {
  ply: number;
  san: string;
  uci: string;
  fen: string; // thế cờ sau nước đi
}

export interface MoveOutcome {
  move: MoveRecord;
  turn: 'w' | 'b';
  isCheck: boolean;
  isGameOver: boolean;
  gameOverReason?: GameOverReason;
  end: GameEnd | null;
  timeSpentMs: number; // thời gian người đi đã dùng cho nước này
  clockAfterMs: number; // đồng hồ của người đi sau nước này (đã cộng giây thưởng)
  clocks: Clocks;
}

export const CHAT_HISTORY = 50;
export interface ChatMessage {
  gameId: number;
  from: { id: number; username: string };
  text: string;
  at: number; // giờ server (ms)
}

export interface GameInit {
  gameId: number;
  code: string;
  timeControl: TimeControl;
  rated: boolean;
  creator: Player;
  creatorColor: Color;
  startFen?: string; // chỉ server dùng (khôi phục ván, kiểm thử); không bao giờ nhận từ client
}

const publicPlayer = (p: Player | null) => (p ? { id: p.userId, username: p.username, elo: p.elo } : null);
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
const winResult = (c: Color): ResultCode => (c === 'white' ? '1-0' : '0-1');

/**
 * Một ván cờ trong bộ nhớ. chess.js là nguồn sự thật về thế cờ và luật đi.
 * Lớp này chỉ giữ trạng thái và tính toán (đồng hồ, kết thúc, xin hòa); hẹn giờ, CSDL và phát sự kiện nằm ở GameService.
 * Mọi hàm nhận `now` (mili-giây của server) để kiểm thử được; không bao giờ dùng thời gian do client gửi.
 *
 * Đồng hồ: `time[c]` là thời gian còn lại của bên c tại lúc `turnStartedAt`. Bên đang đi còn lại
 * `time[c] - (now - turnStartedAt)`. Đồng hồ của bên đi trước chạy ngay từ lúc game:start.
 */
export class GameSession {
  readonly gameId: number;
  readonly code: string;
  readonly timeControl: TimeControl;
  readonly baseMs: number;
  readonly incMs: number;
  readonly rated: boolean;
  /** Thay đổi Elo sau khi ván xếp hạng kết thúc; null nếu chưa kết thúc hoặc ván không xếp hạng. */
  eloChange: { white: { before: number; after: number; delta: number }; black: { before: number; after: number; delta: number } } | null = null;
  readonly creatorId: number;
  /** Ván đấu máy: máy cầm màu `color`, ô `players[color]` luôn là null. */
  bot: { color: Color; level: EngineLevel } | null = null;
  readonly createdAt = Date.now();
  readonly players: Record<Color, Player | null> = { white: null, black: null };
  readonly moves: MoveRecord[] = [];
  readonly chat: ChatMessage[] = []; // CHAT_HISTORY tin gần nhất, chỉ giữ trong bộ nhớ
  status: GameStatus = 'WAITING';
  startedAt: number | null = null;
  endedAt: number | null = null;
  end: GameEnd | null = null;
  turnStartedAt: number | null = null;
  drawOfferBy: Color | null = null;
  private time: Clocks;
  private drawOfferPly: Record<Color, number> = { white: -1, black: -1 }; // số nước đã đi lúc mỗi bên xin hòa lần gần nhất
  private readonly chess: Chess;

  constructor(init: GameInit) {
    this.gameId = init.gameId;
    this.code = init.code;
    this.timeControl = init.timeControl;
    ({ baseMs: this.baseMs, incMs: this.incMs } = parseTimeControl(init.timeControl));
    this.time = { white: this.baseMs, black: this.baseMs };
    this.rated = init.rated;
    this.creatorId = init.creator.userId;
    this.players[init.creatorColor] = init.creator;
    this.chess = new Chess(init.startFen);
  }

  get fen(): string {
    return this.chess.fen();
  }

  get turn(): 'w' | 'b' {
    return this.chess.turn();
  }

  get turnColor(): Color {
    return this.chess.turn() === 'w' ? 'white' : 'black';
  }

  /** Giá trị đồng hồ đã lưu (còn lại tại `turnStartedAt`), dùng để ghi CSDL. */
  get storedClocks(): Clocks {
    return { ...this.time };
  }

  colorOf(userId: number): Color | null {
    if (this.players.white?.userId === userId) return 'white';
    if (this.players.black?.userId === userId) return 'black';
    return null;
  }

  /** Thời gian còn lại của một bên tại thời điểm `now`. */
  remaining(color: Color, now: number): number {
    if (this.status === 'ACTIVE' && this.turnStartedAt !== null && color === this.turnColor) {
      return Math.max(0, this.time[color] - (now - this.turnStartedAt));
    }
    return this.time[color];
  }

  clocks(now: number): Clocks {
    return { white: this.remaining('white', now), black: this.remaining('black', now) };
  }

  /** Bên đang đi đã hết giờ chưa. */
  isFlagged(now: number): boolean {
    return this.status === 'ACTIVE' && this.remaining(this.turnColor, now) <= 0;
  }

  /** Người chơi đổi tên hiển thị khi ván/phòng đang mở: các tin chat, trạng thái gửi đi và PGN về sau dùng tên mới. */
  renamePlayer(userId: number, username: string): void {
    for (const p of [this.players.white, this.players.black]) if (p?.userId === userId) p.username = username;
  }

  /** Ném lỗi nếu người này không vào được phòng (là chính mình, hoặc phòng đã đủ/không còn chờ). */
  assertJoinable(userId: number): void {
    if (this.colorOf(userId)) throw new GameError('CANNOT_JOIN_OWN_ROOM', 'Bạn không thể vào phòng của chính mình');
    if (this.status !== 'WAITING') throw new GameError('ROOM_FULL', 'Phòng đã đủ người hoặc không còn chờ');
  }

  /** Người thứ hai vào phòng: ván bắt đầu và đồng hồ bên đi trước bắt đầu chạy. */
  join(player: Player, now = Date.now()): Color {
    this.assertJoinable(player.userId);
    const color: Color = this.players.white ? 'black' : 'white';
    this.players[color] = player;
    this.status = 'ACTIVE';
    this.startedAt = now;
    this.turnStartedAt = now;
    return color;
  }

  /** Kiểm tra theo thứ tự: thuộc ván → đang ACTIVE → đúng lượt → nước hợp lệ. Mọi dữ liệu do client gửi đều không được tin. */
  playMove(userId: number, input: { from: string; to: string; promotion?: Promotion }, now = Date.now()): MoveOutcome {
    return this.applyMove(this.activeColorOf(userId), input, now);
  }

  /** Nước đi của máy: đi qua đúng các bước kiểm tra như người (đúng lượt, nước hợp lệ). */
  playBotMove(input: { from: string; to: string; promotion?: Promotion }, now = Date.now()): MoveOutcome {
    if (!this.bot) throw new GameError('NOT_YOUR_GAME', 'Ván này không có máy');
    if (this.status !== 'ACTIVE') throw new GameError('GAME_NOT_ACTIVE', 'Ván chưa bắt đầu hoặc đã kết thúc');
    return this.applyMove(this.bot.color, input, now);
  }

  private applyMove(color: Color, input: { from: string; to: string; promotion?: Promotion }, now: number): MoveOutcome {
    if (this.chess.turn() !== (color === 'white' ? 'w' : 'b')) throw new GameError('NOT_YOUR_TURN', 'Chưa đến lượt bạn');

    const candidates = this.chess.moves({ square: input.from as Square, verbose: true }).filter((m) => m.to === input.to);
    if (candidates.length === 0) throw new GameError('ILLEGAL_MOVE', 'Nước đi không hợp lệ');
    const isPromotion = candidates.some((m) => m.promotion);
    if (isPromotion && !input.promotion) throw new GameError('ILLEGAL_MOVE', 'Cần chọn quân phong cấp (q, r, b hoặc n)');
    if (!isPromotion && input.promotion) throw new GameError('ILLEGAL_MOVE', 'Nước đi này không phải nước phong cấp');

    // Đồng hồ: trừ thời gian đã dùng, cộng giây thưởng, bên kia bắt đầu tính giờ
    const timeSpentMs = Math.max(0, now - (this.turnStartedAt ?? now));
    this.time[color] = Math.max(0, this.time[color] - timeSpentMs) + this.incMs;
    this.turnStartedAt = now;
    this.drawOfferBy = null; // có nước đi thì lời xin hòa tự hủy

    const m = this.chess.move({ from: input.from, to: input.to, promotion: input.promotion });
    const move: MoveRecord = { ply: this.moves.length + 1, san: m.san, uci: `${m.from}${m.to}${m.promotion ?? ''}`, fen: this.chess.fen() };
    this.moves.push(move);

    const isGameOver = this.chess.isGameOver();
    const gameOverReason = isGameOver ? this.gameOverReason() : undefined;
    if (gameOverReason) this.finish(gameOverReason === 'checkmate' ? winResult(color) : '1/2-1/2', gameOverReason, gameOverReason === 'checkmate' ? color : null, now);
    return {
      move,
      turn: this.chess.turn(),
      isCheck: this.chess.isCheck(),
      isGameOver,
      ...(gameOverReason && { gameOverReason }),
      end: this.end,
      timeSpentMs,
      clockAfterMs: this.time[color],
      clocks: this.clocks(now),
    };
  }

  /** Bên đang đi hết giờ. Đối thủ thắng nếu còn đủ quân để chiếu hết, ngược lại hòa. */
  timeout(now = Date.now()): GameEnd {
    if (this.status !== 'ACTIVE') throw new GameError('GAME_NOT_ACTIVE', 'Ván chưa bắt đầu hoặc đã kết thúc');
    const loser = this.turnColor;
    const winner = this.hasMatingMaterial(other(loser)) ? other(loser) : null;
    this.finish(winner ? winResult(winner) : '1/2-1/2', 'timeout', winner, now);
    this.time[loser] = 0;
    return this.end!;
  }

  resign(userId: number, now = Date.now()): GameEnd {
    const color = this.activeColorOf(userId);
    this.finish(winResult(other(color)), 'resign', other(color), now);
    return this.end!;
  }

  /** Xin hòa. Mỗi bên chỉ xin một lần ở mỗi thời điểm (số nước đã đi), và chỉ khi chưa có lời xin hòa nào. */
  offerDraw(userId: number): Color {
    const color = this.activeColorOf(userId);
    if (this.drawOfferBy) throw new GameError('DRAW_PENDING', 'Đang có một lời xin hòa chưa được trả lời');
    if (this.drawOfferPly[color] === this.moves.length) throw new GameError('DRAW_OFFER_LIMIT', 'Bạn đã xin hòa ở nước này, hãy đi một nước rồi xin lại');
    this.drawOfferBy = color;
    this.drawOfferPly[color] = this.moves.length;
    return color;
  }

  acceptDraw(userId: number, now = Date.now()): GameEnd {
    this.assertOpponentOffered(userId);
    this.finish('1/2-1/2', 'agreement', null, now);
    return this.end!;
  }

  /** Máy luôn từ chối lời xin hòa của người; trả về màu của máy. */
  botDeclineDraw(): Color {
    if (!this.bot || this.drawOfferBy !== other(this.bot.color)) throw new GameError('NO_DRAW_OFFER', 'Không có lời xin hòa nào để máy trả lời');
    this.drawOfferBy = null;
    return this.bot.color;
  }

  /** Hủy ván (lỗi engine): không có kết quả, không ảnh hưởng thắng/hòa/thua. */
  abort(now = Date.now()): void {
    this.status = 'ABORTED';
    this.turnStartedAt = null;
    this.endedAt = now;
    this.drawOfferBy = null;
  }

  /** Từ chối hòa; trả về màu của bên từ chối. */
  declineDraw(userId: number): Color {
    const color = this.assertOpponentOffered(userId);
    this.drawOfferBy = null;
    return color;
  }

  /** Trạng thái đầy đủ của ván theo góc nhìn của người ở phía `color` (dùng cho game:start, game:state). */
  toState(color: Color, now = Date.now()) {
    return {
      gameId: this.gameId,
      roomCode: this.status === 'WAITING' ? this.code : null, // chỉ để chủ phòng khôi phục khung "đang chờ"
      mode: this.bot ? ('PVE' as const) : ('PVP' as const),
      engine: this.bot ? { color: this.bot.color, level: this.bot.level, name: engineName(this.bot.level) } : null,
      status: this.status,
      color,
      fen: this.fen,
      moves: this.moves.map(({ ply, san, uci }) => ({ ply, san, uci })),
      turn: this.turn,
      clocks: this.clocks(now),
      drawOfferBy: this.drawOfferBy,
      result: this.end?.result ?? null,
      reason: this.end?.reason ?? null,
      players: { white: publicPlayer(this.players.white), black: publicPlayer(this.players.black) },
      timeControl: this.timeControl,
      rated: this.rated,
      elo: this.eloChange,
      chat: this.chat,
      serverTime: now,
    };
  }

  /** PGN đầy đủ (có tiêu đề) để lưu khi ván kết thúc. */
  pgn(): string {
    const headers: Record<string, string> = {
      Event: 'Chess Online',
      Date: new Date(this.startedAt ?? this.createdAt).toISOString().slice(0, 10).replace(/-/g, '.'),
      White: this.players.white?.username ?? (this.bot?.color === 'white' ? engineName(this.bot.level) : '?'),
      Black: this.players.black?.username ?? (this.bot?.color === 'black' ? engineName(this.bot.level) : '?'),
      Result: this.end?.result ?? '*',
      TimeControl: `${this.baseMs / 1000}+${this.incMs / 1000}`,
      ...(this.end && { Termination: this.end.reason }),
    };
    for (const [k, v] of Object.entries(headers)) this.chess.setHeader(k, v);
    return this.chess.pgn();
  }

  /** Chụp trạng thái để hoàn lại khi ghi CSDL thất bại (bộ nhớ và CSDL không được lệch nhau). */
  snapshot() {
    return {
      status: this.status,
      players: { ...this.players },
      time: { ...this.time },
      turnStartedAt: this.turnStartedAt,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      end: this.end,
      drawOfferBy: this.drawOfferBy,
      drawOfferPly: { ...this.drawOfferPly },
      plies: this.moves.length,
    };
  }

  restore(s: ReturnType<GameSession['snapshot']>): void {
    while (this.moves.length > s.plies) {
      this.chess.undo();
      this.moves.pop();
    }
    this.status = s.status;
    this.players.white = s.players.white;
    this.players.black = s.players.black;
    this.time = { ...s.time };
    this.turnStartedAt = s.turnStartedAt;
    this.startedAt = s.startedAt;
    this.endedAt = s.endedAt;
    this.end = s.end;
    this.drawOfferBy = s.drawOfferBy;
    this.drawOfferPly = { ...s.drawOfferPly };
  }

  /** Màu của người chơi, với điều kiện thuộc ván và ván đang ACTIVE. */
  private activeColorOf(userId: number): Color {
    const color = this.colorOf(userId);
    if (!color) throw new GameError('NOT_YOUR_GAME', 'Bạn không thuộc ván này');
    if (this.status !== 'ACTIVE') throw new GameError('GAME_NOT_ACTIVE', 'Ván chưa bắt đầu hoặc đã kết thúc');
    return color;
  }

  private assertOpponentOffered(userId: number): Color {
    const color = this.activeColorOf(userId);
    if (!this.drawOfferBy || this.drawOfferBy === color) throw new GameError('NO_DRAW_OFFER', 'Đối thủ chưa xin hòa');
    return color;
  }

  /** Chốt kết quả: dừng đồng hồ (trừ phần thời gian bên đang đi đã dùng) và đóng ván. */
  private finish(result: ResultCode, reason: EndReason, winner: Color | null, now: number): void {
    if (this.turnStartedAt !== null) {
      const running = this.turnColor;
      this.time[running] = Math.max(0, this.time[running] - (now - this.turnStartedAt));
    }
    this.turnStartedAt = null;
    this.status = 'FINISHED';
    this.end = { result, reason, winner };
    this.endedAt = now;
    this.drawOfferBy = null;
  }

  /** Thêm tin chat của một người trong ván; chỉ giữ CHAT_HISTORY tin gần nhất. */
  addChat(userId: number, text: string, at = Date.now()): ChatMessage {
    const color = this.colorOf(userId);
    const p = color && this.players[color];
    if (!p) throw new GameError('NOT_YOUR_GAME', 'Bạn không thuộc ván này');
    const msg: ChatMessage = { gameId: this.gameId, from: { id: p.userId, username: p.username }, text, at };
    this.chat.push(msg);
    if (this.chat.length > CHAT_HISTORY) this.chat.splice(0, this.chat.length - CHAT_HISTORY);
    return msg;
  }

  /** Một bên offline quá hạn: bên đó thua do bỏ ván. */
  abandon(loser: Color, now = Date.now()): GameEnd {
    if (this.status !== 'ACTIVE') throw new GameError('GAME_NOT_ACTIVE', 'Ván chưa bắt đầu hoặc đã kết thúc');
    this.finish(winResult(other(loser)), 'abandoned', other(loser), now);
    return this.end!;
  }

  /**
   * Dựng lại ván ACTIVE từ dữ liệu CSDL khi server khởi động lại. Đồng hồ giữ nguyên giá trị đã lưu và bên đang đi
   * được tính lại từ `now` (thời gian server tắt không bị trừ vào ai).
   */
  static resume(d: { gameId: number; code: string; timeControl: TimeControl; rated: boolean; white: Player | null; black: Player | null; bot?: { color: Color; level: EngineLevel }; ucis: string[]; time: Clocks; startedAt: number | null }, now = Date.now()): GameSession {
    const human = d.white ?? d.black!;
    const s = new GameSession({ gameId: d.gameId, code: d.code, timeControl: d.timeControl, rated: d.rated, creator: human, creatorColor: d.white ? 'white' : 'black' });
    if (d.white && d.black) s.players.black = d.black;
    s.bot = d.bot ?? null;
    for (const uci of d.ucis) {
      const m = s.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      s.moves.push({ ply: s.moves.length + 1, san: m.san, uci, fen: s.chess.fen() });
    }
    s.time = { ...d.time };
    s.status = 'ACTIVE';
    s.startedAt = d.startedAt ?? now;
    s.turnStartedAt = now;
    return s;
  }

  /** Ván người với máy: ACTIVE ngay, đồng hồ bên đi trước (trắng) chạy từ `now`. */
  static vsEngine(d: { gameId: number; timeControl: TimeControl; human: Player; humanColor: Color; level: EngineLevel }, now = Date.now()): GameSession {
    const s = new GameSession({ gameId: d.gameId, code: '', timeControl: d.timeControl, rated: false, creator: d.human, creatorColor: d.humanColor });
    s.bot = { color: other(d.humanColor), level: d.level };
    s.status = 'ACTIVE';
    s.startedAt = now;
    s.turnStartedAt = now;
    return s;
  }

  /** Còn đủ quân để chiếu hết không (quy tắc đơn giản: có tốt/xe/hậu, hoặc từ hai quân nhẹ trở lên). */
  private hasMatingMaterial(color: Color): boolean {
    let minors = 0;
    for (const piece of this.chess.board().flat()) {
      if (!piece || piece.color !== (color === 'white' ? 'w' : 'b')) continue;
      if (piece.type === 'p' || piece.type === 'r' || piece.type === 'q') return true;
      if (piece.type === 'n' || piece.type === 'b') minors++;
    }
    return minors >= 2;
  }

  private gameOverReason(): GameOverReason {
    const c = this.chess;
    if (c.isCheckmate()) return 'checkmate';
    if (c.isStalemate()) return 'stalemate';
    if (c.isInsufficientMaterial()) return 'insufficient_material';
    if (c.isThreefoldRepetition()) return 'threefold';
    return 'fifty_move'; // chess.js chỉ còn luật 50 nước trong nhóm hòa
  }
}
