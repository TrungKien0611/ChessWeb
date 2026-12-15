# Bot đo độ trễ / tải (load test)

Bot không giao diện: mỗi cặp `loadbot_<n>` tạo phòng (ván **không tính Elo**), chơi nước hợp lệ ngẫu nhiên bằng chess.js, chờ `game:move_ok` rồi mới đi tiếp, đủ số nước thì bên tạo phòng xin thua để kết thúc ván.
Tài khoản `loadbot_1 … loadbot_2N` được tự đăng ký (mật khẩu `LoadBot@2026`, email `loadbot_<n>@loadtest.local`). Script từ chối chạy nếu tài khoản không phải bot thường, **không bao giờ dùng admin hay player1–3**.

## Yêu cầu
- Server và PostgreSQL đang chạy (`cd server && npm run dev`).
- Không cài thêm thư viện: script dùng `socket.io-client`, `chess.js`, `tsx` đã có trong `server/node_modules`.
- Nên chạy trên máy dev/DB thử, không chạy vào dữ liệu thật dùng chung.

## Lệnh (chạy trong thư mục `server`)
| Mức | Lệnh |
|---|---|
| 10 ván đồng thời | `npm run loadtest -- --games=10 --moves=20` |
| 25 ván đồng thời | `npm run loadtest -- --games=25 --moves=30` |
| 50 ván đồng thời | `npm run loadtest -- --games=50 --moves=30` |
| Tăng tải dần | `npm run loadtest -- --games=50 --moves=30 --ramp` (mỗi ván cách nhau 500 ms, hoặc `--ramp=200`) |
| Có rớt mạng | `npm run loadtest -- --games=25 --moves=30 --churn` |

Tham số: `--games` (số ván, 1–200), `--moves` (tổng số nước/ván, tính cả hai bên, mặc định 20), `--url` (mặc định `http://localhost:4000`), `--timecontrol` (`3+2`, `5+0` mặc định, `10+0`), `--ramp[=ms]`, `--churn`.
`--churn`: khoảng 1/3 số ván, bot quân Đen ngắt kết nối giữa ván, chờ 1,5 giây rồi kết nối lại và gửi `game:rejoin`.
Nhấn **Ctrl+C** bất cứ lúc nào: bot xin thua các ván còn dở, đóng socket, in báo cáo (các ván bị dừng không tính là hoàn thành).

Lần đầu chạy sẽ đăng ký tài khoản; token được lưu ở `results/.tokens.json` để các lần sau không phải đăng nhập lại (đăng nhập bị giới hạn 10 lần/phút/IP). Nếu cần đăng nhập lại mà bị giới hạn, script tự chờ rồi thử lại.

## Đọc kết quả
- **Độ trễ nước đi**: từ lúc gửi `game:move` đến lúc nhận `game:move_ok` (ms). `p95` = 95% nước đi nhanh hơn mức này; `max` là nước chậm nhất. Với mạng nội bộ, p95 dưới ~100 ms là tốt; tăng vọt khi nâng số ván nghĩa là server/DB bắt đầu quá tải.
- **Nước đi**: `ok` (được chấp nhận), `bị từ chối` (nhận `game:move_rejected`), `lỗi/timeout` (không nhận `game:move_ok` trong 8 giây hoặc ack lỗi). Bình thường: bị từ chối = 0 và lỗi = 0.
- **Ván hoàn thành** phải bằng số ván đã chạy; **lỗi kết nối** bình thường là 0. Với `--churn` xem thêm số lần rejoin và rejoin thất bại (phải bằng 0).
- File xuất ra `tools/loadtest/results/` (đã nằm trong `.gitignore`): `loadtest_<N>games_<thời gian>.json` (tổng hợp) và `.csv` (từng nước: `game,bot,ply,latency_ms,result`) để vẽ biểu đồ trong Excel.

## Xóa dữ liệu bot
Dùng file SQL kèm theo (xóa user `loadbot_%`, ván, nước đi, chat, phân tích, lịch sử Elo liên quan):

```bash
psql "postgresql://USER:PASS@localhost:5432/DBNAME" -f tools/loadtest/cleanup.sql
```

Hoặc chạy nhanh trong psql:

```sql
BEGIN;
CREATE TEMP TABLE bot_users AS SELECT id FROM users WHERE username LIKE 'loadbot\_%';
CREATE TEMP TABLE bot_games AS SELECT id FROM games WHERE white_id IN (SELECT id FROM bot_users) OR black_id IN (SELECT id FROM bot_users);
DELETE FROM ai_usage_logs WHERE user_id IN (SELECT id FROM bot_users) OR game_id IN (SELECT id FROM bot_games);
DELETE FROM audit_logs WHERE user_id IN (SELECT id FROM bot_users);
DELETE FROM user_reports WHERE game_id IN (SELECT id FROM bot_games) OR reporter_id IN (SELECT id FROM bot_users) OR reported_id IN (SELECT id FROM bot_users) OR handled_by_id IN (SELECT id FROM bot_users);
DELETE FROM games WHERE id IN (SELECT id FROM bot_games);
DELETE FROM users WHERE id IN (SELECT id FROM bot_users);
COMMIT;
```

Sau khi xóa, nên xóa luôn `tools/loadtest/results/.tokens.json` (token cũ không còn tài khoản).
