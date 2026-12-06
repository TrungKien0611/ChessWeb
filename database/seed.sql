-- Tài khoản mẫu cho môi trường phát triển.
-- Mật khẩu chung của cả 4 tài khoản: Rook@2026
-- Hash bcrypt cost 10 (tạo bằng bcryptjs). Chạy lại nhiều lần không lỗi: tài khoản đã có thì bỏ qua.
-- elo, wins, draws, losses, status lấy giá trị mặc định trong database.sql (elo = 1200).
INSERT INTO users (username, email, password_hash, role) VALUES
  ('admin', 'admin@chess.local', '$2b$10$1pJyV1c2QMCnIzceawtmIeKiHLIe/l7grZnQhcxRh5TtoVL7XexI.', 'ADMIN'),
  ('player1', 'player1@chess.local', '$2b$10$s73BmmN131M.QFtTuZ0xrulgwqMWT8tIy/OymBy..wWOLL4CiH/Yy', 'PLAYER'),
  ('player2', 'player2@chess.local', '$2b$10$miG/.h5CwP3yY49ovT3.UOzhU8gw33GmmFpZZfRIDT4o.pI0Nycj2', 'PLAYER'),
  ('player3', 'player3@chess.local', '$2b$10$FHc52Q922xPUFavAKPAM1enBDS2hgqcMAakPn3DNQ7UE5iflbdV6e', 'PLAYER')
ON CONFLICT DO NOTHING;
