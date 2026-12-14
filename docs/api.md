# Đặc tả REST API

Nguồn: `server/src/app.ts`, `server/src/modules/auth`, `server/src/modules/game`, `server/src/modules/user`, `server/src/modules/leaderboard`, `server/src/middlewares`. Cập nhật: 13/12/2026.
Ký hiệu: ✅ đã làm · ⏳ chưa làm.
Base URL: `http://localhost:4000/api`.

## 1. Quy ước chung

| Mục | Quy ước |
|---|---|
| Dữ liệu | JSON, header `Content-Type: application/json` |
| Thành công | `{ "data": ... }` |
| Lỗi | `{ "error": { "code": "...", "message": "..." } }` (không có `data`) |
| Xác thực | Header `Authorization: Bearer <token>` |
| JWT | HS256, payload `{ id, role, iat, exp }`, hạn theo `JWT_EXPIRES_IN` (mặc định `7d`) |
| Kiểm tra mỗi request | Server đọc lại người dùng từ CSDL: tài khoản bị khóa thì trả 403 ngay, `role` lấy từ CSDL chứ không từ token |

Đối tượng `user` (không bao giờ có mật khẩu):

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `id` | number | |
| `username` | string | |
| `email` | string | luôn chữ thường |
| `role` | string | `PLAYER` hoặc `ADMIN` |
| `status` | string | `ACTIVE` hoặc `LOCKED` |
| `elo` | number | mặc định 1200 (theo CSDL) |
| `wins`, `draws`, `losses` | number | mặc định 0 |
| `created_at` | string | ISO 8601 |

Lỗi chung của mọi đường dẫn:

| HTTP | `code` | `message` | Khi nào |
|---|---|---|---|
| 400 | `BAD_JSON` | JSON không hợp lệ | Body không phải JSON hợp lệ |
| 404 | `NOT_FOUND` | Không tìm thấy đường dẫn | Đường dẫn không tồn tại |
| 409 | `CONFLICT` | Dữ liệu đã tồn tại | Vi phạm ràng buộc duy nhất của CSDL (hiếm: hai yêu cầu trùng cùng lúc) |
| 500 | `INTERNAL_ERROR` | Lỗi máy chủ | Lỗi máy chủ |

## 2. Đã làm ✅

### GET /api/health

Không cần đăng nhập. Phản hồi `200`:

```json
{ "data": { "status": "ok" } }
```

### POST /api/auth/register

Không cần đăng nhập. Tạo tài khoản `PLAYER`, `ACTIVE`, `elo` mặc định của CSDL.

| Trường | Kiểu | Quy tắc |
|---|---|---|
| `username` | string | cắt khoảng trắng; 3-20 ký tự chữ, số hoặc `_`; không phân biệt hoa thường khi kiểm tra trùng |
| `email` | string | cắt khoảng trắng, đổi chữ thường, đúng định dạng email |
| `password` | string | 8-72 ký tự |

Phản hồi `201`:

```json
{
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": 5, "username": "Kien_Test", "email": "kien@example.com",
      "role": "PLAYER", "status": "ACTIVE", "elo": 1200,
      "wins": 0, "draws": 0, "losses": 0, "created_at": "2026-12-05T11:44:16.666Z"
    }
  }
}
```

| HTTP | `code` | `message` |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Các lỗi nối bằng `; `: `Thiếu tên đăng nhập`, `Tên đăng nhập gồm 3-20 ký tự chữ, số hoặc dấu _`, `Thiếu email`, `Email không hợp lệ`, `Thiếu mật khẩu`, `Mật khẩu tối thiểu 8 ký tự`, `Mật khẩu tối đa 72 ký tự` |
| 409 | `EMAIL_TAKEN` | Email đã được sử dụng |
| 409 | `USERNAME_TAKEN` | Tên đăng nhập đã được sử dụng |

Ví dụ lỗi `400` (body `{"username":"ab","email":"abc","password":"123"}`):

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Tên đăng nhập gồm 3-20 ký tự chữ, số hoặc dấu _; Email không hợp lệ; Mật khẩu tối thiểu 8 ký tự" } }
```

### POST /api/auth/login

Không cần đăng nhập. Giới hạn **10 lần/phút/IP**.

| Trường | Kiểu | Quy tắc |
|---|---|---|
| `email` | string | cắt khoảng trắng, đổi chữ thường, không rỗng (chỉ đăng nhập bằng email, không dùng username) |
| `password` | string | không rỗng |

Phản hồi `200`: cùng dạng với đăng ký, `{ "data": { "token": "...", "user": { ... } } }`.

| HTTP | `code` | `message` |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `Thiếu email`, `Thiếu mật khẩu` (nối bằng `; `) |
| 401 | `INVALID_CREDENTIALS` | Email hoặc mật khẩu không đúng (dùng chung cho sai email và sai mật khẩu) |
| 403 | `ACCOUNT_LOCKED` | Tài khoản đã bị khóa (chỉ báo khi mật khẩu đúng) |
| 429 | `TOO_MANY_REQUESTS` | Đăng nhập quá nhiều lần, vui lòng thử lại sau 1 phút |

Header khi giới hạn: `RateLimit-Policy: 10;w=60`, `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`; khi bị `429` có thêm `Retry-After: 60`.

Ví dụ:

```json
// request
{ "email": "player1@chess.local", "password": "Rook@2026" }
// 401
{ "error": { "code": "INVALID_CREDENTIALS", "message": "Email hoặc mật khẩu không đúng" } }
```

### GET /api/auth/me

Cần đăng nhập (`Authorization: Bearer <token>`). Phản hồi `200` (lưu ý: `user` nằm trong `data`, không có `token`):

```json
{
  "data": {
    "user": {
      "id": 2, "username": "player1", "email": "player1@chess.local",
      "role": "PLAYER", "status": "ACTIVE", "elo": 1200,
      "wins": 0, "draws": 0, "losses": 0, "created_at": "2026-12-05T11:44:12.795Z"
    }
  }
}
```

| HTTP | `code` | `message` | Khi nào |
|---|---|---|---|
| 401 | `UNAUTHORIZED` | Bạn chưa đăng nhập | Không có header `Bearer` |
| 401 | `INVALID_TOKEN` | Phiên đăng nhập không hợp lệ hoặc đã hết hạn | Token sai, hết hạn, hoặc người dùng không còn |
| 403 | `ACCOUNT_LOCKED` | Tài khoản đã bị khóa | Tài khoản bị khóa (kể cả khi token còn hạn) |
| 404 | `NOT_FOUND` | Không tìm thấy người dùng | Gần như không xảy ra vì đã kiểm tra ở bước xác thực |

### GET /api/games

Cần đăng nhập. Lịch sử các ván **đã kết thúc** (`status = FINISHED`) của người đang đăng nhập, mới nhất trước (`ended_at`, rồi `id`). Chỉ trả ván của chính mình.

Query (kiểm tra bằng Zod, sai thì `400 VALIDATION_ERROR`):

| Tham số | Mặc định | Quy tắc |
|---|---|---|
| `page` | 1 | số nguyên ≥ 1 |
| `limit` | 10 | số nguyên 1-50 |
| `result` | `all` | `all`, `win`, `loss` hoặc `draw`, tính theo góc nhìn của người gọi |

Phản hồi `200`:

```json
{
  "data": {
    "items": [
      {
        "id": 124,
        "mode": "PVP", "opponent": { "id": 4, "username": "player3", "elo": null, "isBot": false },
        "color": "black",
        "outcome": "win",
        "result": "0-1",
        "reason": "checkmate",
        "timeControl": "3+2",
        "movesCount": 4,
        "rated": false,
        "endedAt": "2026-12-13T05:48:10.123Z"
      }
    ],
    "page": 1, "limit": 10, "total": 65, "totalPages": 7
  }
}
```

- `mode`: `"PVP"` hoặc `"PVE"` (đấu máy). `opponent`: với ván máy là `{ "id": null, "username": "Stockfish (Dễ)", "elo": null, "isBot": true }` (tên theo mức Dễ/Trung bình/Khó); người thật có `isBot: false`. `opponent.elo`: Elo của đối thủ **trước ván** lấy từ `rating_history`; `null` với ván không xếp hạng (và ván cũ chưa có Elo).
- `outcome`: `win`, `loss` hoặc `draw` theo góc nhìn của người gọi. `result`: `1-0`, `0-1` hoặc `1/2-1/2`. `reason`: `checkmate`, `stalemate`, `insufficient_material`, `threefold`, `fifty_move`, `timeout`, `resign`, `agreement`, `abandoned`.
- `timeControl`: dạng `"<phút>+<giây thưởng>"`. `totalPages` tối thiểu 1; trang vượt quá thì `items` rỗng nhưng `total` vẫn đúng.
- Một truy vấn lấy luôn người chơi, số nước và Elo (không N+1).

### GET /api/games/:id

Cần đăng nhập. Chi tiết một ván **đã kết thúc**. Chỉ hai người chơi của ván hoặc `ADMIN` được xem. `:id` là số nguyên dương.

Phản hồi `200`:

```json
{
  "data": {
    "id": 121, "mode": "PVP",
    "white": { "id": 2, "username": "player1", "elo": null, "isBot": false },
    "black": { "id": 3, "username": "player2", "elo": null, "isBot": false },
    "myColor": "white", "outcome": "win", "result": "1-0", "reason": "checkmate",
    "timeControl": "3+2", "rated": false,
    "startedAt": "2026-12-13T05:47:50.000Z", "endedAt": "2026-12-13T05:48:02.000Z",
    "pgn": "[Event \"Chess Online\"] ... 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0",
    "moves": [
      { "ply": 1, "san": "e4", "uci": "e2e4", "fen": "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", "timeSpentMs": 1200, "clockAfterMs": 180800 }
    ]
  }
}
```

- `moves` theo thứ tự `ply` tăng dần; `fen` là thế cờ **sau** nước đi; thế cờ ban đầu là thế chuẩn `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`.
- `myColor` và `outcome` là `null` khi `ADMIN` xem ván của người khác.

| HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `id` không phải số nguyên dương |
| 403 | `FORBIDDEN` | Không phải người chơi của ván và không phải `ADMIN` (kiểm tra trước trạng thái ván nên không lộ ván đang chơi của người khác) |
| 404 | `NOT_FOUND` | Không có ván này |
| 409 | `GAME_NOT_FINISHED` | Ván chưa kết thúc (đang chờ/đang chơi/đã hủy) |

Ván đấu máy (`mode: "PVE"`): bên của máy có dạng `{ "id": null, "username": "Stockfish (Dễ)", "elo": null, "isBot": true }` ở `white`/`black`; người xem vẫn phải là người chơi của ván hoặc admin.

### GET /api/users/me/stats

Cần đăng nhập. Thắng/hòa/thua tính trực tiếp từ **mọi ván đã kết thúc** (kể cả ván không xếp hạng). Phản hồi `200`:

```json
{
  "data": {
    "games": 65, "wins": 13, "draws": 7, "losses": 45,
    "winRate": 20,
    "elo": 1200,
    "rank": 12,
    "recent": [ { "id": 124, "mode": "PVP", "opponent": { "id": 4, "username": "player3", "elo": 1200, "isBot": false }, "color": "black", "outcome": "win", "result": "0-1", "reason": "checkmate", "timeControl": "3+2", "movesCount": 4, "rated": true, "endedAt": "..." } ]
  }
}
```

`winRate`: phần trăm thắng (0 nếu chưa có ván), làm tròn 1 chữ số thập phân. `recent`: tối đa 5 ván gần nhất, cùng dạng với `items` của `GET /api/games`. `elo`: Elo hiện tại. `rank`: hạng toàn cầu (cùng cách xếp với bảng xếp hạng), `null` nếu chưa đủ điều kiện xếp hạng.

### GET /api/leaderboard

Cần đăng nhập. Query: `page` (≥ 1, mặc định 1), `limit` (1–100, mặc định 20). Sai tham số → `400 VALIDATION_ERROR`.

Chỉ tính tài khoản `ACTIVE`, vai trò `PLAYER`, đã chơi **ít nhất 1 ván xếp hạng** (`users.wins + draws + losses > 0`). Thứ tự: Elo giảm dần; bằng Elo thì nhiều ván hơn đứng trước; cuối cùng theo `id` tăng dần (nên hạng luôn liên tục, không có đồng hạng). Số ván và tỉ lệ thắng ở đây chỉ tính ván xếp hạng. Phản hồi `200`:

```json
{
  "data": {
    "items": [ { "rank": 1, "id": 7, "username": "player1", "elo": 1216, "games": 5, "winRate": 60 } ],
    "page": 1, "limit": 20, "total": 3, "totalPages": 1,
    "me": { "rank": 2, "id": 4, "username": "player3", "elo": 1184, "games": 3, "winRate": 33.3 }
  }
}
```

`me`: mục của người đang đăng nhập; `me.rank` là `null` nếu họ chưa có ván xếp hạng, là admin hoặc bị khóa.

### GET /api/users/:id/profile

Cần đăng nhập, xem được hồ sơ của người khác. `:id` không phải số nguyên dương → `400`; không có người này hoặc là admin → `404 NOT_FOUND`. Không trả email, vai trò, trạng thái. Phản hồi `200`:

```json
{
  "data": {
    "id": 7, "username": "player1", "joinedAt": "...", "elo": 1216, "rank": 1,
    "games": 65, "wins": 13, "draws": 7, "losses": 45, "winRate": 20,
    "recent": [ { "id": 124, "mode": "PVP", "opponent": { "id": 4, "username": "player3", "elo": 1200, "isBot": false }, "color": "black", "outcome": "win", "result": "0-1", "reason": "checkmate", "timeControl": "3+2", "movesCount": 4, "rated": true, "endedAt": "..." } ]
  }
}
```

`games/wins/draws/losses/winRate` và `recent` (tối đa 10, theo góc nhìn của chủ hồ sơ) tính từ mọi ván đã kết thúc, giống `GET /api/users/me/stats`. `rank` có thể `null`. Chi tiết ván (`GET /api/games/:id`) vẫn chỉ dành cho người trong ván hoặc admin.

### GET /api/users/:id/rating-history

Cần đăng nhập. Query: `limit` (1–200, mặc định 50). Lỗi như `profile`. Trả các điểm Elo **cũ → mới**, lấy `limit` điểm gần nhất, mỗi ván xếp hạng một điểm:

```json
{ "data": { "items": [ { "gameId": 124, "before": 1200, "after": 1216, "delta": 16, "at": "..." } ] } }
```

### Elo (quy tắc ghi nhận)

- K = 32, kỳ vọng `1 / (1 + 10^((Rđối − Rmình) / 400))`, Elo mới = Elo cũ + K × (điểm − kỳ vọng), làm tròn số nguyên (thắng 1, hòa 0.5, thua 0). Hai bên đổi cùng số điểm và trái dấu; Elo tối thiểu 100.
- Chỉ ván **xếp hạng** (`is_rated = true`, người với người) kết thúc ở mọi lý do (chiếu hết, hết giờ, đầu hàng, hòa, bỏ ván...). Trong **cùng một transaction** với việc lưu kết quả ván: cập nhật `users.elo`, `wins/draws/losses` của hai bên và ghi hai dòng `rating_history`. Ván chỉ được chốt khi đang `ACTIVE` và mỗi cặp (`game_id`, `user_id`) là duy nhất, nên Elo không bao giờ cộng hai lần.
- Ván không xếp hạng vẫn lưu kết quả nhưng không đổi Elo, không ghi `rating_history`.
- Bảng `games` không có cột Elo trước/sau; số liệu này nằm ở `rating_history`.
- Realtime: `game:over.elo` và `game:state.elo` xem `docs/events.md`.

Middleware `requireRole('ADMIN')` trả `403 FORBIDDEN` (`Bạn không có quyền`) khi sai vai trò; đã có sẵn nhưng chưa gắn vào đường dẫn nào.

## 3. Chưa làm ⏳

Quyền: "Đăng nhập" = mọi người dùng đã đăng nhập; "Chủ ván/ADMIN" = người chơi trong ván đó hoặc admin; "ADMIN" = chỉ quản trị viên.

### Người chơi

| Phương thức | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| GET | `/api/games/:id/analysis` | Chủ ván/ADMIN | Kết quả phân tích sau ván (`PENDING`, `DONE`, `FAILED`) |
| POST | `/api/games/:id/analysis` | Chủ ván/ADMIN | Yêu cầu phân tích lại ván |

### Quản trị (ADMIN)

| Phương thức | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| GET | `/api/admin/users` | ADMIN | Danh sách người dùng, tìm kiếm, phân trang |
| POST | `/api/admin/users/:id/lock` | ADMIN | Khóa tài khoản |
| POST | `/api/admin/users/:id/unlock` | ADMIN | Mở khóa tài khoản |
| POST | `/api/admin/users/:id/reset-password` | ADMIN | Đặt lại mật khẩu người dùng |
| GET | `/api/admin/games` | ADMIN | Danh sách ván, lọc theo trạng thái |
| POST | `/api/admin/games/:id/abort` | ADMIN | Hủy ván treo |
| GET | `/api/admin/audit-logs` | ADMIN | Nhật ký hành động quản trị |
| GET | `/api/admin/stats` | ADMIN | Thống kê: người dùng, ván đang chơi, ván hôm nay, ván đã phân tích |
