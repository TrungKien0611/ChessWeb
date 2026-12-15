# ROOK — Chess Online

Ứng dụng web chơi cờ vua trực tuyến theo mô hình Client-Server (đồ án môn Lập trình mạng, VKU): chơi với người qua ghép nhanh hoặc phòng riêng, đấu máy Stockfish, xếp hạng Elo, xem lại ván, phân tích ván bằng Stockfish + nhận xét AI (Gemini) và trang quản trị.

## Kiến trúc

- **Client** (React) gọi REST (`/api`, axios) cho dữ liệu tĩnh và giữ một kết nối **Socket.IO** cho ván đang chơi.
- **Server** (Express + Socket.IO) là nơi duy nhất quyết định luật cờ, đồng hồ và kết quả: mọi nước đi đều được kiểm tra bằng chess.js, thời gian lấy theo giờ server.
- Mỗi ván đang chơi là một `GameSession` trong bộ nhớ, ghi xuống PostgreSQL sau từng nước (server khởi động lại vẫn khôi phục được ván ACTIVE).
- **Stockfish** chạy như tiến trình con (UCI): vừa làm đối thủ đấu máy, vừa đánh giá từng thế cờ khi phân tích ván.
- **Gemini** (tùy chọn) viết nhận xét từ kết quả Stockfish; thiếu khóa API thì bỏ qua bước này.
- **PostgreSQL** (Docker) lưu người dùng, ván, nước đi, lịch sử Elo, phân tích, nhật ký quản trị. Truy cập qua Prisma.

## Công nghệ

React 19 + Vite + TypeScript + Tailwind · Node.js + Express 5 + Socket.IO · PostgreSQL 16 + Prisma · chess.js · Stockfish · Google Gemini API · Vitest.

## Yêu cầu cài đặt

Node.js 20+ (khuyên dùng 22), Docker Desktop, Git. Stockfish là tùy chọn nhưng cần cho đấu máy và phân tích ván mới (xem phần Stockfish).

## Chạy từ đầu

```bash
# 1. Cơ sở dữ liệu (lần đầu tự chạy database/database.sql và database/seed.sql)
docker compose up -d

# 2. Server
cd server
cp .env.example .env        # Windows: copy .env.example .env  rồi mở .env, điền JWT_SECRET (hướng dẫn trong file)
npm install
npx prisma generate
npm run seed:demo           # dữ liệu demo (ván, Elo, phân tích...); bỏ qua nếu không cần
npm run dev                 # http://localhost:4000

# 3. Client (cửa sổ terminal khác)
cd client
cp .env.example .env        # mặc định đã trỏ về localhost:4000
npm install
npm run dev                 # http://localhost:5173
```

Nếu CSDL đã tạo từ trước (volume cũ) và thiếu 4 tài khoản có sẵn: `docker exec -i chess-db psql -U chess -d chess < database/seed.sql`.
Muốn làm lại CSDL từ đầu: `docker compose down -v` rồi `docker compose up -d`.

## Tài khoản

Mật khẩu chung: **`Rook@2026`** (đăng nhập bằng email).

| Vai trò | Email |
|---|---|
| Quản trị | `admin@chess.local` |
| Người chơi | `player1@chess.local`, `player2@chess.local`, `player3@chess.local` |
| Demo (sau `seed:demo`) | `minh@chess.local`, `lan@chess.local`, `huy@chess.local`, `khoa@chess.local`, `thao@chess.local`... (`cuong` đang bị khóa) |

`npm run seed:demo` chạy lại nhiều lần không nhân đôi dữ liệu. `npm run seed:demo -- --reset` xóa dữ liệu demo rồi nạp lại (không đụng admin/player1-3). Xem `docs/demo.md` để biết kịch bản trình diễn.

## Kiểm thử và đo tải

```bash
cd server
npm test                                          # Vitest: luật cờ, đồng hồ, Elo, hàng chờ, chat, phân tích (không cần DB/Stockfish)
npm run loadtest -- --games=10 --moves=20         # đo độ trễ (cần server + DB đang chạy); 25/50 ván, --ramp, --churn
```

Hướng dẫn đo tải và dọn dữ liệu bot: `tools/loadtest/README.md`. Test thủ công: `docs/test-cases.md`. Các script `npm run test:game|clock|rejoin|queue|history|elo|pve|admin|analysis` là kiểm thử tích hợp, cần server đang chạy.

## Stockfish

Tải bản phù hợp hệ điều hành tại <https://stockfishchess.org/download/> (Windows: bản `x86-64-avx2`), giải nén rồi đặt file chạy vào `server/engines/stockfish/` (thư mục này không được commit). Trỏ đường dẫn trong `server/.env`:

```
STOCKFISH_PATH=engines/stockfish/stockfish-windows-x86-64-avx2.exe
```

Đường dẫn tính từ thư mục `server/` hoặc là đường dẫn tuyệt đối. Kiểm tra: `npm run test:engine`. Không có Stockfish thì đấu máy và phân tích ván mới báo lỗi; các bản phân tích tạo sẵn bởi `seed:demo` vẫn xem được. Nhận xét AI cần `GEMINI_API_KEY` trong `server/.env` (không commit file này).

## Cấu trúc thư mục

```
client/            Giao diện React (src/features: trang; src/api: REST; src/socket: Socket.IO; src/i18n/vi.ts: chuỗi tiếng Việt)
server/src/        Express + Socket.IO (modules: REST; game: luật, đồng hồ, Elo; realtime: sự kiện; analysis, ai, engine)
server/scripts/    Script kiểm thử tích hợp và seed-demo.ts
server/tests/      Vitest
database/          database.sql (schema), seed.sql (tài khoản có sẵn)
docs/              api.md, events.md, test-cases.md, demo.md
tools/loadtest/    Bot đo độ trễ / tải
```

## Ghi chú

- Giải đấu và báo cáo vi phạm là trang/khối "Sắp ra mắt". Đăng nhập Google và quên mật khẩu chưa có (nút bị vô hiệu hóa).
- Cài đặt (âm thanh, gợi ý nước đi, tọa độ) hiện chỉ là giao diện, chưa tác động tới bàn cờ.
- Đặc tả API: `docs/api.md`; sự kiện thời gian thực: `docs/events.md`.
