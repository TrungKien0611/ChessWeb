import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/game/GameSession';
import { den, di, loi, nguoiNgoai, T0, trang, vanMoi } from './helpers';

const FEN_NHAP_THANH = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

describe('Nước đi hợp lệ và không hợp lệ', () => {
  it('nước đi hợp lệ được chấp nhận và đổi lượt', () => {
    const s = vanMoi();
    const out = s.playMove(trang.userId, { from: 'e2', to: 'e4' }, T0 + 1000);
    expect(out.move.san).toBe('e4');
    expect(out.move.uci).toBe('e2e4');
    expect(out.turn).toBe('b');
    expect(s.turnColor).toBe('black');
    expect(s.moves).toHaveLength(1);
  });

  it('nước đi sai luật (tốt đi ba ô) bị từ chối ILLEGAL_MOVE và thế cờ không đổi', () => {
    const s = vanMoi();
    const fen = s.fen;
    loi(() => s.playMove(trang.userId, { from: 'e2', to: 'e5' }, T0 + 1000), 'ILLEGAL_MOVE');
    expect(s.fen).toBe(fen);
    expect(s.moves).toHaveLength(0);
  });

  it('đi từ ô trống hoặc ô ngoài bàn cờ bị từ chối ILLEGAL_MOVE', () => {
    const s = vanMoi();
    loi(() => s.playMove(trang.userId, { from: 'e4', to: 'e5' }, T0 + 1000), 'ILLEGAL_MOVE');
    loi(() => s.playMove(trang.userId, { from: 'z9', to: 'e5' }, T0 + 1000), 'ILLEGAL_MOVE');
  });

  it('không được đi quân của đối phương', () => {
    const s = vanMoi();
    loi(() => s.playMove(trang.userId, { from: 'e7', to: 'e5' }, T0 + 1000), 'ILLEGAL_MOVE');
  });

  it('không được để vua của mình bị chiếu (nước đi tự sát bị từ chối)', () => {
    const s = vanMoi({ fen: '4r2k/8/8/8/8/8/4B3/4K3 w - - 0 1' }); // tượng e2 đang bị ghim bởi xe e8
    loi(() => s.playMove(trang.userId, { from: 'e2', to: 'd3' }, T0 + 1000), 'ILLEGAL_MOVE');
  });
});

describe('Sai lượt và người ngoài', () => {
  it('đi sai lượt bị từ chối NOT_YOUR_TURN', () => {
    const s = vanMoi();
    loi(() => s.playMove(den.userId, { from: 'e7', to: 'e5' }, T0 + 1000), 'NOT_YOUR_TURN');
  });

  it('đi sai lượt không làm đổi đồng hồ', () => {
    const s = vanMoi();
    const before = s.storedClocks;
    loi(() => s.playMove(den.userId, { from: 'e7', to: 'e5' }, T0 + 5000), 'NOT_YOUR_TURN');
    expect(s.storedClocks).toEqual(before);
    expect(s.turnStartedAt).toBe(T0);
  });

  it('người ngoài ván không thể đi thay (NOT_YOUR_GAME)', () => {
    const s = vanMoi();
    loi(() => s.playMove(nguoiNgoai.userId, { from: 'e2', to: 'e4' }, T0 + 1000), 'NOT_YOUR_GAME');
    expect(s.moves).toHaveLength(0);
  });

  it('phòng đang chờ (chưa có đối thủ) chưa cho đi (GAME_NOT_ACTIVE)', () => {
    const s = new GameSession({ gameId: 500, code: 'WAIT', timeControl: '3+2', rated: true, creator: trang, creatorColor: 'white' });
    loi(() => s.playMove(trang.userId, { from: 'e2', to: 'e4' }, T0), 'GAME_NOT_ACTIVE');
  });

  it('người thứ hai vào phòng thì ván chuyển sang ACTIVE, không vào được phòng của chính mình', () => {
    const s = new GameSession({ gameId: 501, code: 'WAIT2', timeControl: '3+2', rated: true, creator: trang, creatorColor: 'white' });
    loi(() => s.join(trang, T0), 'CANNOT_JOIN_OWN_ROOM');
    expect(s.join(den, T0)).toBe('black');
    expect(s.status).toBe('ACTIVE');
    loi(() => s.join(nguoiNgoai, T0), 'ROOM_FULL');
  });
});

describe('Nhập thành', () => {
  it('Trắng nhập thành cả hai phía (O-O và O-O-O)', () => {
    const a = vanMoi({ fen: FEN_NHAP_THANH });
    expect(a.playMove(trang.userId, { from: 'e1', to: 'g1' }, T0 + 1000).move.san).toBe('O-O');
    expect(a.fen.split(' ')[0].split('/')[7]).toBe('R4RK1');
    const b = vanMoi({ fen: FEN_NHAP_THANH });
    expect(b.playMove(trang.userId, { from: 'e1', to: 'c1' }, T0 + 1000).move.san).toBe('O-O-O');
    expect(b.fen.split(' ')[0].split('/')[7]).toBe('2KR3R');
  });

  it('Đen nhập thành cả hai phía', () => {
    const a = vanMoi({ fen: FEN_NHAP_THANH.replace(' w ', ' b ') });
    expect(a.playMove(den.userId, { from: 'e8', to: 'g8' }, T0 + 1000).move.san).toBe('O-O');
    const b = vanMoi({ fen: FEN_NHAP_THANH.replace(' w ', ' b ') });
    expect(b.playMove(den.userId, { from: 'e8', to: 'c8' }, T0 + 1000).move.san).toBe('O-O-O');
  });

  it('không nhập thành khi vua đang bị chiếu', () => {
    const s = vanMoi({ fen: '4r2k/8/8/8/8/8/8/4K2R w K - 0 1' });
    loi(() => s.playMove(trang.userId, { from: 'e1', to: 'g1' }, T0 + 1000), 'ILLEGAL_MOVE');
  });

  it('không nhập thành khi vua phải đi qua ô bị chiếu', () => {
    const s = vanMoi({ fen: '5r1k/8/8/8/8/8/8/4K2R w K - 0 1' }); // xe f8 khống chế f1
    loi(() => s.playMove(trang.userId, { from: 'e1', to: 'g1' }, T0 + 1000), 'ILLEGAL_MOVE');
  });

  it('không nhập thành khi ô vua đến bị chiếu', () => {
    const s = vanMoi({ fen: '6rk/8/8/8/8/8/8/4K2R w K - 0 1' }); // xe g8 khống chế g1
    loi(() => s.playMove(trang.userId, { from: 'e1', to: 'g1' }, T0 + 1000), 'ILLEGAL_MOVE');
  });

  it('không nhập thành khi có quân cản giữa vua và xe', () => {
    const s = vanMoi({ fen: 'r3k2r/8/8/8/8/8/8/R3K1NR w KQkq - 0 1' });
    loi(() => s.playMove(trang.userId, { from: 'e1', to: 'g1' }, T0 + 1000), 'ILLEGAL_MOVE');
  });

  it('vua đã đi (dù quay về chỗ cũ) thì mất quyền nhập thành', () => {
    const s = vanMoi({ fen: FEN_NHAP_THANH });
    di(s, ['e1e2', 'e8e7', 'e2e1', 'e7e8']);
    loi(() => s.playMove(trang.userId, { from: 'e1', to: 'g1' }, T0 + 9000), 'ILLEGAL_MOVE');
    loi(() => s.playMove(trang.userId, { from: 'e1', to: 'c1' }, T0 + 9000), 'ILLEGAL_MOVE');
  });

  it('xe đã đi thì mất quyền nhập thành phía xe đó', () => {
    const s = vanMoi({ fen: FEN_NHAP_THANH });
    di(s, ['h1h2', 'h8h7', 'h2h1', 'h7h8']);
    loi(() => s.playMove(trang.userId, { from: 'e1', to: 'g1' }, T0 + 9000), 'ILLEGAL_MOVE');
    expect(s.playMove(trang.userId, { from: 'e1', to: 'c1' }, T0 + 9000).move.san).toBe('O-O-O'); // phía xe a1 vẫn được
  });
});

describe('Bắt tốt qua đường', () => {
  it('tốt bắt tốt qua đường ngay sau khi đối phương đi tốt hai ô', () => {
    const s = vanMoi();
    di(s, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
    const out = s.playMove(trang.userId, { from: 'e5', to: 'd6' }, T0 + 9000);
    expect(out.move.san).toBe('exd6');
    expect(s.fen.split(' ')[0].split('/')[3]).toBe('8'); // tốt đen ở d5 đã bị ăn
  });

  it('chỉ được bắt qua đường ngay lượt kế tiếp, đi một nước khác rồi thì mất quyền', () => {
    const s = vanMoi();
    di(s, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'h2h3', 'h7h6']);
    loi(() => s.playMove(trang.userId, { from: 'e5', to: 'd6' }, T0 + 9000), 'ILLEGAL_MOVE');
  });
});

describe('Phong cấp', () => {
  const FEN = '8/P6k/8/8/8/8/8/K7 w - - 0 1';

  it('phong cấp với quân hợp lệ thành công (hậu, xe, tượng, mã)', () => {
    for (const p of ['q', 'r', 'b', 'n'] as const) {
      const s = vanMoi({ fen: FEN });
      const out = s.playMove(trang.userId, { from: 'a7', to: 'a8', promotion: p }, T0 + 1000);
      expect(out.move.uci).toBe(`a7a8${p}`);
    }
  });

  it('nước tốt tới hàng cuối mà thiếu quân phong cấp bị từ chối ILLEGAL_MOVE', () => {
    const s = vanMoi({ fen: FEN });
    loi(() => s.playMove(trang.userId, { from: 'a7', to: 'a8' }, T0 + 1000), 'ILLEGAL_MOVE');
    expect(s.moves).toHaveLength(0);
  });

  it('gửi quân phong cấp cho một nước đi thường bị từ chối ILLEGAL_MOVE', () => {
    const s = vanMoi();
    loi(() => s.playMove(trang.userId, { from: 'e2', to: 'e4', promotion: 'q' }, T0 + 1000), 'ILLEGAL_MOVE');
  });

  // LỖI ĐÃ BIẾT (xem báo cáo): quân phong cấp ngoài q/r/b/n (ví dụ 'k') làm chess.js ném Error thường thay vì GameError,
  // và đồng hồ đã bị trừ trước khi lỗi. Tầng socket chặn bằng Zod nên không tới được từ client; test dùng it.fails để ghi nhận.
  it.fails('[LỖI ĐÃ BIẾT] quân phong cấp không hợp lệ ("k") phải bị từ chối ILLEGAL_MOVE và không đổi đồng hồ', () => {
    const s = vanMoi({ fen: FEN });
    const clocks = s.storedClocks;
    loi(() => s.playMove(trang.userId, { from: 'a7', to: 'a8', promotion: 'k' as never }, T0 + 5000), 'ILLEGAL_MOVE');
    expect(s.storedClocks).toEqual(clocks);
  });
});

describe('Kết thúc ván bằng luật cờ', () => {
  it('chiếu hết (nước đi cuối): Đen thắng, lý do checkmate', () => {
    const s = vanMoi();
    di(s, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(s.status).toBe('FINISHED');
    expect(s.end).toEqual({ result: '0-1', reason: 'checkmate', winner: 'black' });
  });

  it('chiếu hết trả về isGameOver và gameOverReason trong kết quả nước đi', () => {
    const s = vanMoi();
    di(s, ['f2f3', 'e7e5', 'g2g4']);
    const out = s.playMove(den.userId, { from: 'd8', to: 'h4' }, T0 + 9000);
    expect(out.isGameOver).toBe(true);
    expect(out.gameOverReason).toBe('checkmate');
    expect(out.isCheck).toBe(true);
  });

  it('hết nước đi nhưng không bị chiếu (stalemate): hòa', () => {
    const s = vanMoi({ fen: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1' });
    s.playMove(trang.userId, { from: 'f1', to: 'f7' }, T0 + 1000);
    expect(s.end).toEqual({ result: '1/2-1/2', reason: 'stalemate', winner: null });
  });

  it('thiếu quân chiếu hết (vua + tượng đấu vua): hòa insufficient_material', () => {
    const s = vanMoi({ fen: '7k/8/8/8/8/8/7p/4K1B1 w - - 0 1' });
    s.playMove(trang.userId, { from: 'g1', to: 'h2' }, T0 + 1000);
    expect(s.end).toEqual({ result: '1/2-1/2', reason: 'insufficient_material', winner: null });
  });

  it('lặp thế ba lần: hòa threefold', () => {
    const s = vanMoi();
    di(s, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']);
    expect(s.status).toBe('ACTIVE');
    di(s, ['f6g8'], 1000, T0 + 7000);
    expect(s.end).toEqual({ result: '1/2-1/2', reason: 'threefold', winner: null });
  });

  it('luật 50 nước (100 nước nửa không bắt quân/đi tốt): hòa fifty_move', () => {
    const s = vanMoi({ fen: '7k/8/8/8/8/8/8/R3K3 w - - 99 80' });
    s.playMove(trang.userId, { from: 'a1', to: 'a2' }, T0 + 1000);
    expect(s.end).toEqual({ result: '1/2-1/2', reason: 'fifty_move', winner: null });
  });

  it('chưa đủ 100 nước nửa thì ván vẫn tiếp tục', () => {
    const s = vanMoi({ fen: '7k/8/8/8/8/8/8/R3K3 w - - 98 80' });
    s.playMove(trang.userId, { from: 'a1', to: 'a2' }, T0 + 1000);
    expect(s.status).toBe('ACTIVE');
  });

  it('sau khi ván kết thúc không thể đi tiếp (GAME_NOT_ACTIVE) và thế cờ không đổi', () => {
    const s = vanMoi();
    di(s, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const fen = s.fen;
    loi(() => s.playMove(trang.userId, { from: 'a2', to: 'a3' }, T0 + 9000), 'GAME_NOT_ACTIVE');
    loi(() => s.playMove(den.userId, { from: 'a7', to: 'a6' }, T0 + 9000), 'GAME_NOT_ACTIVE');
    expect(s.fen).toBe(fen);
  });

  it('PGN có tiêu đề kết quả và lý do kết thúc', () => {
    const s = vanMoi();
    di(s, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const pgn = s.pgn();
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toContain('[Termination "checkmate"]');
    expect(pgn).toContain('Qh4#');
  });
});
