# Đặc tả REST API

Nguồn: `server/src/app.ts`, `server/src/modules/auth`, `server/src/middlewares`. Cập nhật: 05/12/2026.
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

Middleware `requireRole('ADMIN')` trả `403 FORBIDDEN` (`Bạn không có quyền`) khi sai vai trò; đã có sẵn nhưng chưa gắn vào đường dẫn nào.

## 3. Chưa làm ⏳

Quyền: "Đăng nhập" = mọi người dùng đã đăng nhập; "Chủ ván/ADMIN" = người chơi trong ván đó hoặc admin; "ADMIN" = chỉ quản trị viên.

### Người chơi

| Phương thức | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| GET | `/api/users/:id` | Đăng nhập | Hồ sơ người chơi: Elo, thắng/hòa/thua |
| GET | `/api/leaderboard` | Đăng nhập | Bảng xếp hạng Elo, có phân trang |
| GET | `/api/games` | Đăng nhập | Lịch sử ván của tôi, có phân trang |
| GET | `/api/games/:id` | Chủ ván/ADMIN | Chi tiết ván: danh sách nước đi, PGN, kết quả |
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
