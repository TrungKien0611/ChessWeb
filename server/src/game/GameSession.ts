import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { GameError } from './errors';

export type Color = 'white' | 'black';
export type GameStatus = 'WAITING' | 'ACTIVE' | 'FINISHED';
export type TimeControl = '3+2' | '5+0' | '10+0';
export type Promotion = 'q' | 'r' | 'b' | 'n';
export type GameOverReason = 'checkmate' | 'stalemate' | 'insufficient_material' | 'threefold' | 'fifty_move';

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

/**
 * Một ván cờ trong bộ nhớ. chess.js là nguồn sự thật về thế cờ và luật đi.
 * Chỗ mở rộng cho các bước sau: đồng hồ (thêm trường + `clocks` trong toState),
 * kết thúc ván (thêm result/endReason khi `status` chuyển FINISHED), vào lại ván (toState + moves).
 */
export class GameSession {
  readonly gameId: number;
  readonly code: string;
  readonly timeControl: TimeControl;
  readonly rated: boolean;
  readonly creatorId: number;
  readonly createdAt = Date.now();
  readonly players: Record<Color, Player | null> = { white: null, black: null };
  readonly moves: MoveRecord[] = [];
  status: GameStatus = 'WAITING';
  private readonly chess: Chess;

  constructor(init: GameInit) {
    this.gameId = init.gameId;
    this.code = init.code;
    this.timeControl = init.timeControl;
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

  colorOf(userId: number): Color | null {
    if (this.players.white?.userId === userId) return 'white';
    if (this.players.black?.userId === userId) return 'black';
    return null;
  }

  /** Ném lỗi nếu người này không vào được phòng (là chính mình, hoặc phòng đã đủ/không còn chờ). */
  assertJoinable(userId: number): void {
    if (this.colorOf(userId)) throw new GameError('CANNOT_JOIN_OWN_ROOM', 'Bạn không thể vào phòng của chính mình');
    if (this.status !== 'WAITING') throw new GameError('ROOM_FULL', 'Phòng đã đủ người hoặc không còn chờ');
  }

  join(player: Player): Color {
    this.assertJoinable(player.userId);
    const color: Color = this.players.white ? 'black' : 'white';
    this.players[color] = player;
    this.status = 'ACTIVE';
    return color;
  }

  /** Kiểm tra theo thứ tự: thuộc ván → đang ACTIVE → đúng lượt → nước hợp lệ. Mọi dữ liệu do client gửi đều không được tin. */
  playMove(userId: number, input: { from: string; to: string; promotion?: Promotion }): MoveOutcome {
    const color = this.colorOf(userId);
    if (!color) throw new GameError('NOT_YOUR_GAME', 'Bạn không thuộc ván này');
    if (this.status !== 'ACTIVE') throw new GameError('GAME_NOT_ACTIVE', 'Ván chưa bắt đầu hoặc đã kết thúc');
    if (this.chess.turn() !== (color === 'white' ? 'w' : 'b')) throw new GameError('NOT_YOUR_TURN', 'Chưa đến lượt bạn');

    const candidates = this.chess.moves({ square: input.from as Square, verbose: true }).filter((m) => m.to === input.to);
    if (candidates.length === 0) throw new GameError('ILLEGAL_MOVE', 'Nước đi không hợp lệ');
    const isPromotion = candidates.some((m) => m.promotion);
    if (isPromotion && !input.promotion) throw new GameError('ILLEGAL_MOVE', 'Cần chọn quân phong cấp (q, r, b hoặc n)');
    if (!isPromotion && input.promotion) throw new GameError('ILLEGAL_MOVE', 'Nước đi này không phải nước phong cấp');

    const m = this.chess.move({ from: input.from, to: input.to, promotion: input.promotion });
    const move: MoveRecord = { ply: this.moves.length + 1, san: m.san, uci: `${m.from}${m.to}${m.promotion ?? ''}`, fen: this.chess.fen() };
    this.moves.push(move);

    const isGameOver = this.chess.isGameOver();
    if (isGameOver) this.status = 'FINISHED'; // bước sau: ghi kết quả, Elo, phát game:over
    return {
      move,
      turn: this.chess.turn(),
      isCheck: this.chess.isCheck(),
      isGameOver,
      ...(isGameOver && { gameOverReason: this.gameOverReason() }),
    };
  }

  /** Trạng thái đầy đủ của ván theo góc nhìn của người ở phía `color` (dùng cho game:start, sau này cho vào lại ván). */
  toState(color: Color) {
    return {
      gameId: this.gameId,
      mode: 'PVP' as const,
      status: this.status,
      color,
      fen: this.fen,
      moves: this.moves.map(({ ply, san, uci }) => ({ ply, san, uci })),
      turn: this.turn,
      clocks: null, // chưa có đồng hồ
      players: { white: publicPlayer(this.players.white), black: publicPlayer(this.players.black) },
      timeControl: this.timeControl,
      rated: this.rated,
      serverTime: Date.now(),
    };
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
