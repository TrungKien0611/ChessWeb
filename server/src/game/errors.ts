export type GameErrorCode =
  | 'NOT_FOUND'
  | 'ROOM_FULL'
  | 'ALREADY_IN_GAME'
  | 'CANNOT_JOIN_OWN_ROOM'
  | 'NOT_YOUR_GAME'
  | 'NOT_YOUR_TURN'
  | 'GAME_NOT_ACTIVE'
  | 'ILLEGAL_MOVE';

export class GameError extends Error {
  constructor(
    public code: GameErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'GameError';
  }
}
