// Tên room của Socket.IO
export const userRoom = (userId: number) => `user:${userId}`; // mọi tab của một người
export const gameRoom = (gameId: number) => `game:${gameId}`; // hai người chơi của một ván
