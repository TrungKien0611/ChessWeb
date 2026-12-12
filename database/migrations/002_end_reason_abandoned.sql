-- Bước 9: thêm lý do kết thúc 'abandoned' (bỏ ván do offline quá hạn).
-- Chạy một lần trên CSDL đã tạo từ database.sql cũ:  psql -U chess -d chess -f database/migrations/002_end_reason_abandoned.sql
ALTER TABLE games DROP CONSTRAINT IF EXISTS games_end_reason_chk;
ALTER TABLE games ADD CONSTRAINT games_end_reason_chk CHECK (end_reason IS NULL OR end_reason IN
  ('checkmate', 'timeout', 'resign', 'stalemate', 'insufficient_material', 'threefold', 'fifty_move', 'agreement', 'abandoned'));
