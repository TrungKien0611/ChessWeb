# Kịch bản demo (7–8 phút)

Tổng thời gian: ~7 phút 30 giây. Lời thoại in nghiêng chỉ là gợi ý, nói ngắn theo ý mình. "Dự phòng" là việc làm ngay nếu bước đó lỗi, không dừng lại xin lỗi.

## Tài khoản dùng khi demo

Mật khẩu chung **`Rook@2026`**, đăng nhập bằng email.

| Dùng cho | Email | Ghi chú |
|---|---|---|
| Người chơi A (trình duyệt 1) | `player1@chess.local` | Có sẵn lịch sử và 2 ván đã phân tích |
| Người chơi B (trình duyệt 2, cửa sổ ẩn danh) | `player2@chess.local` | |
| Quản trị | `admin@chess.local` | Mở ở trình duyệt thứ ba hoặc cửa sổ ẩn danh khác |
| Người chơi thay thế | `player3@chess.local` | Nếu B bị lỗi |
| Dữ liệu bảng xếp hạng | `minh`, `lan`, `huy`, `khoa`, `thao` (`@chess.local`) | Không cần đăng nhập |

## Thứ tự mở sẵn các tab

1. **Trình duyệt 1** (thường): tab 1 `http://localhost:5173` đăng nhập **player1** (trang Tổng quan); tab 2 trang **Bảng xếp hạng** của player1; tab 3 file `docs/demo.md` hoặc sơ đồ kiến trúc.
2. **Trình duyệt 2** (cửa sổ ẩn danh): đăng nhập **player2**, ở trang Tìm trận.
3. **Trình duyệt 3** (cửa sổ ẩn danh khác hoặc trình duyệt khác): đăng nhập **admin**, ở trang Tổng quan quản trị.
4. Terminal: log server (`npm run dev`) và kết quả đo tải đã chạy sẵn (`tools/loadtest/results/`).

Đặt hai cửa sổ người chơi cạnh nhau để khán giả thấy cả hai bàn cờ.

## Checklist trước giờ G (làm trước 30 phút)

- [ ] Docker Desktop đang chạy: `docker compose up -d`, `docker ps` thấy `chess-db` ở trạng thái healthy.
- [ ] `server/.env` có đủ `DATABASE_URL`, `JWT_SECRET`, `STOCKFISH_PATH` (và `GEMINI_API_KEY` nếu muốn thử AI thật). Không để lộ file này khi chia sẻ màn hình.
- [ ] Stockfish đúng chỗ: `cd server && npm run test:engine` báo PASS (cần cho phần đấu máy).
- [ ] Nạp lại dữ liệu sạch: `npm run seed:demo -- --reset`. Không còn ván treo: ở trang admin > Ván đấu lọc "Đang chơi" phải trống (nếu còn thì hủy).
- [ ] `npm run dev` ở server (thấy "Server chạy tại http://localhost:4000") và `npm run dev` ở client.
- [ ] Chạy thử `cd server && npm test` (PASS 100%) và một lượt đo tải nhỏ (`npm run loadtest -- --games=10 --moves=20`), ghi lại số liệu vào bảng ở mục (k). Sau đó chạy `tools/loadtest/cleanup.sql` nếu không muốn thấy tài khoản `loadbot_*`.
- [ ] Mạng ổn định (hoặc dùng điểm phát wifi riêng). Phần phân tích dùng dữ liệu có sẵn nên **không cần mạng/Gemini**.
- [ ] Hai người chơi đã đăng nhập sẵn ở hai trình duyệt, tắt thông báo hệ thống, tắt tiện ích trình duyệt, phóng to chữ (Ctrl +) cho khán phòng.
- [ ] Phiên đăng nhập lưu theo từng tab/cửa sổ (sessionStorage): **đừng đóng tab đã đăng nhập**, nếu lỡ đóng thì đăng nhập lại.
- [ ] Không bấm vào trang **Cài đặt** (công tắc chưa tác động tới bàn cờ).

## Kịch bản

### (a) Kiến trúc, 1 phút
Mở sơ đồ hoặc README, chỉ vào 4 khối: Client React, Server Express + Socket.IO, PostgreSQL, Stockfish.
*"Client chỉ hiển thị và gửi yêu cầu. Server là nơi duy nhất quyết định luật cờ, đồng hồ và kết quả, nên không ai gian lận được bằng cách sửa client. REST dùng cho dữ liệu như lịch sử, bảng xếp hạng; Socket.IO dùng cho ván đang chơi. Stockfish vừa làm đối thủ vừa phân tích ván."*
Dự phòng: không có sơ đồ thì vẽ nhanh 4 hộp lên giấy/bảng.

### (b) Đăng nhập hai tài khoản, 30 giây
Ở hai trình duyệt, cho thấy cả hai đã đăng nhập (player1 / player2), thanh trên cùng hiện "Đã kết nối · xx ms".
*"Hai người chơi ở hai trình duyệt khác nhau, mỗi người một kết nối Socket.IO được xác thực bằng JWT."*
Dự phòng: nếu bị đăng xuất, đăng nhập lại bằng email + `Rook@2026`. Nếu đăng nhập báo "quá nhiều lần", chờ 1 phút (giới hạn 10 lần/phút) hoặc dùng tài khoản đang mở sẵn.

### (c) Phòng riêng và vài nước đi kèm chat, 1 phút 30 giây
player1: **Tìm trận** > **Phòng riêng** > chọn 5+0, **bật "Tính Elo"** > Tạo phòng, đọc mã 6 ký tự. player2 nhập mã vào phòng. Đi 4–5 nước, gõ vài tin chat ngắn ("Chào bạn", "Chúc may mắn").
*"Phòng riêng dùng mã, ghép nhanh thì server tự ghép hai người cùng bộ thời gian. Mọi nước đi gửi lên server kiểm tra rồi phát lại cho cả hai."*
Dự phòng: tạo phòng báo "Bạn đang có một ván hoặc phòng khác" thì có ván treo: vào ván đó và đầu hàng, hoặc nhờ admin hủy (mục j). Có thể thay bằng **Ghép nhanh** (player2 cũng vào Ghép nhanh cùng bộ thời gian), ván này tính Elo.

### (d) Đồng hồ, 30 giây
Chỉ đồng hồ đếm ngược của bên đang đến lượt, đồng hồ đứng bên kia, và +2 giây khi đi xong nếu chơi 3+2.
*"Đồng hồ do server tính, client chỉ đếm hiển thị. Hết giờ server tự xử thua, không cần ai bấm."*
Dự phòng: không cần đợi hết giờ (giao diện chọn bộ thời gian tối thiểu 3 phút). Nếu bị hỏi, nói test tự động đã kiểm tra hết giờ bằng đồng hồ giả (`npm test`, nhóm "Đồng hồ").

### (e) F5 và ngắt mạng giữa ván, 1 phút
1. player2 bấm **F5** giữa ván: trang tải lại, vẫn đúng ván, đúng bàn cờ và đồng hồ. Phía player1 thấy đối thủ ngoại tuyến vài giây rồi trực tuyến lại.
2. (Tùy chọn) player2 mở DevTools > Network > Offline trong 5–10 giây rồi bật lại: giao diện báo mất kết nối, tự kết nối lại.
*"Server giữ ván trong bộ nhớ và trong CSDL. Mất kết nối dưới 60 giây thì vào lại được; quá 60 giây xử thua do bỏ ván."*
Dự phòng: nếu F5 bị đăng xuất (do đóng tab trước đó), đăng nhập lại: server tự đưa vào ván đang chơi. Nếu ván đã kết thúc vì quá thời gian chờ, bắt đầu một ván mới nhanh bằng Ghép nhanh.

### (f) Kết thúc ván, Elo, bảng xếp hạng, 1 phút
player2 **đầu hàng** (hoặc dựng chiếu hết nhanh nếu hai người đã thống nhất nước đi). Hộp thoại kết thúc hiện kết quả và Elo mới (+/−). Sang tab **Bảng xếp hạng** của player1 và tải lại: thứ hạng/Elo đã đổi.
*"Elo tính bằng công thức chuẩn, K = 32, ghi một lần duy nhất khi ván kết thúc, kể cả khi hai sự kiện kết thúc đến cùng lúc."*
Dự phòng: nếu quên bật "Tính Elo", Elo sẽ không đổi: chỉ vào bảng xếp hạng có sẵn (minh, lan, huy...) để giải thích, rồi chơi lại ván Ghép nhanh.

### (g) Lịch sử và xem lại, 45 giây
player1: **Lịch sử ván**, lọc Thắng/Thua/Hòa, bấm một ván để xem lại; dùng các nút bước tới/lui và bấm một nước trong danh sách.
*"Mọi nước đi, đồng hồ và PGN đều lưu trong CSDL nên xem lại được bất kỳ lúc nào."*
Dự phòng: lịch sử trống thì chạy `npm run seed:demo`.

### (h) Phân tích ván bằng dữ liệu có sẵn, 1 phút
Trong **Lịch sử ván** của player1, mở ván **đối thủ huy, 3+2, thua do đầu hàng (12 ngày trước)** hoặc ván **đối thủ player2, 5+0, thắng (2 ngày trước)** > **Phân tích ván**. Chỉ vào độ chính xác hai bên, biểu đồ đánh giá, các nước bị gắn "Sai lầm"/"Thiếu chính xác" và nhận xét AI.
*"Stockfish đánh giá từng thế cờ, mất bao nhiêu điểm thì gắn nhãn tương ứng; AI chỉ viết nhận xét từ số liệu đó. Hai ván này đã phân tích sẵn nên demo không cần mạng."*
Dự phòng: nếu bấm vào ván khác chưa có phân tích, hệ thống sẽ chạy Stockfish (cần `STOCKFISH_PATH`, mất vài chục giây) và AI (cần khóa Gemini); nếu không có thì quay lại hai ván có sẵn.

### (i) Đấu máy, 45 giây
player1: **Tìm trận** > **Đấu với máy** > mức Dễ, 5+0 > đi 2–3 nước, máy trả lời.
*"Máy là Stockfish chạy tiến trình con, mức độ chỉnh bằng Skill Level. Ván đấu máy không tính Elo."*
Dự phòng: nếu báo "Máy chưa sẵn sàng", kiểm tra `STOCKFISH_PATH` (checklist); nếu không kịp, bỏ qua mục này và nói rõ cần Stockfish.

### (j) Trang admin, 1 phút 30 giây
1. admin: **Tổng quan**: số người dùng, ván đang chơi, hai biểu đồ 14 ngày.
2. Cho player1 và player2 bắt đầu một ván mới (Ghép nhanh hoặc phòng riêng). Ở admin **Ván đấu** > lọc "Đang chơi" > **Hủy ván**: cả hai người chơi nhận thông báo ván bị hủy, Elo không đổi.
3. Bắt đầu một ván nữa, ở admin **Người dùng** > **Khóa** người đang chơi (player2), nhập lý do: player2 bị ngắt kết nối ngay và bị đưa về trang đăng nhập, ván bị xử thua. Sau đó **Mở khóa**.
4. **Nhật ký**: các thao tác vừa làm xuất hiện cùng lý do.
*"Mọi thao tác quản trị đều được ghi nhật ký, kể cả lý do. Khóa tài khoản có hiệu lực ngay, không đợi người đó đăng xuất."*
Dự phòng: nếu thao tác trực tiếp lỗi, mở **Nhật ký** có sẵn (khóa/mở khóa `duc`, `cuong`, hủy ván) để minh họa. Nhớ **mở khóa** player2 trước khi dùng lại.

### (k) Số liệu đo tải, 30 giây
Mở kết quả `tools/loadtest/results/*.json` hoặc dán bảng sau (điền số đo thật của máy trình diễn):

| Mức | Ván đồng thời | p50 (ms) | p95 (ms) | p99 (ms) | Nước lỗi |
|---|---|---|---|---|---|
| 10 | 10 | | | | |
| 25 | 25 | | | | |
| 50 | 50 | | | | |

*"Bot mô phỏng 50 ván chạy cùng lúc, đo từ lúc gửi nước đến lúc nhận xác nhận. Độ trễ vẫn thấp và không có nước bị lỗi. Ngoài ra có 128 test tự động chạy 100% PASS."*
Dự phòng: không có số liệu thì chạy trực tiếp `npm run loadtest -- --games=10 --moves=20` (khoảng 2 giây) và đọc kết quả.

## Sau buổi demo

- `npm run seed:demo -- --reset` để đưa dữ liệu về trạng thái sạch.
- Dọn tài khoản bot đo tải: `psql ... -f tools/loadtest/cleanup.sql` (xem `tools/loadtest/README.md`).
