-- Xóa toàn bộ tài khoản loadbot_% và dữ liệu liên quan. Chạy: psql "$DATABASE_URL" -f tools/loadtest/cleanup.sql
-- (nếu DATABASE_URL có ?schema=public thì bỏ phần đó đi, psql không nhận tham số này)
BEGIN;

CREATE TEMP TABLE bot_users AS SELECT id FROM users WHERE username LIKE 'loadbot\_%';
CREATE TEMP TABLE bot_games AS
  SELECT id FROM games WHERE white_id IN (SELECT id FROM bot_users) OR black_id IN (SELECT id FROM bot_users);

-- Bảng tham chiếu không có ON DELETE CASCADE
DELETE FROM ai_usage_logs WHERE user_id IN (SELECT id FROM bot_users) OR game_id IN (SELECT id FROM bot_games);
DELETE FROM audit_logs    WHERE user_id IN (SELECT id FROM bot_users);
DELETE FROM user_reports  WHERE game_id IN (SELECT id FROM bot_games)
   OR reporter_id IN (SELECT id FROM bot_users) OR reported_id IN (SELECT id FROM bot_users) OR handled_by_id IN (SELECT id FROM bot_users);
-- moves, chat_messages, analyses, rating_history tự xóa theo ván (ON DELETE CASCADE)
DELETE FROM games WHERE id IN (SELECT id FROM bot_games);
DELETE FROM users WHERE id IN (SELECT id FROM bot_users);

COMMIT;
