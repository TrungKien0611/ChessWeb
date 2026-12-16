# Đặc tả REST API

Nguồn: `server/src/app.ts`, `server/src/modules/auth`, `server/src/modules/game`, `server/src/modules/user`, `server/src/modules/leaderboard`, `server/src/middlewares`. Cập nhật: 16/12/2026.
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

### GET /api/games/:id/analysis

Cần đăng nhập. Chỉ hai người chơi của ván hoặc `ADMIN` (người khác `403 FORBIDDEN`). Ván không có `404 NOT_FOUND`; ván chưa kết thúc `409 GAME_NOT_FINISHED`. Phản hồi `200`:

```json
{ "data": {
  "status": "DONE",
  "result": {
    "depth": 12,
    "evals": [0, 0, 0, -800, -800],
    "moves": [ { "ply": 3, "san": "Qg4", "color": "white", "evalBefore": 0, "evalAfter": -800, "loss": 800, "label": "blunder", "bestSan": "e5" } ],
    "white": { "accuracy": 50.9, "best": 1, "good": 0, "inaccuracy": 0, "mistake": 0, "blunder": 1 },
    "black": { "accuracy": 100, "best": 1, "good": 0, "inaccuracy": 0, "mistake": 0, "blunder": 0 }
  },
  "ai": { "status": "DONE", "model": "gemini-2.0-flash", "summary": "...", "keyMoments": [ { "ply": 3, "explanation": "...", "suggestion": "..." } ], "tips": ["..."] },
  "aiAvailable": true
} }
```

- `status`: `NONE` (chưa có bản phân tích), `PENDING` (kèm `progress: { done, total }`, tính theo số thế cờ đã đánh giá), `DONE` (có `result`), `FAILED` (kèm `error`).
- `ai` chỉ có khi đã từng yêu cầu AI: `status` là `PENDING`, `DONE` (có `summary`, `keyMoments`, `tips`) hoặc `FAILED`. `aiAvailable` cho biết server có bật AI (đủ `GEMINI_API_KEY` và `AI_ENABLED=true`).
- Điểm (`evals`, `evalBefore`, `evalAfter`) là centipawn **theo góc nhìn quân Trắng**, `evals[ply]` là điểm sau `ply` nước (`evals[0]` là thế ban đầu). Chiếu hết được quy đổi thành giá trị lớn rồi mọi điểm bị cắt trong khoảng ±1000 để thế đã thắng chắc không bị phạt quá nặng.

### POST /api/games/:id/analysis

Cần đăng nhập, cùng quyền và lỗi `403/404/409` như `GET`. Yêu cầu phân tích (và nhận xét AI nếu AI đang bật):
- Chưa có bản nào: tạo bản `PENDING`, xếp vào hàng đợi nền rồi trả ngay (client hỏi lại bằng `GET`).
- Đã `DONE`: trả luôn, **không chạy lại Stockfish**; chỉ chạy thêm bước AI nếu chưa có hoặc lần trước `FAILED`.
- `FAILED`: chạy lại.
- Vượt giới hạn AI mỗi ngày: `429 AI_LIMIT_REACHED` với body `{ "error": { "code", "message" }, "data": <như GET> }`, tức vẫn kèm phần Stockfish; Stockfish vẫn chạy bình thường, chỉ không gọi AI.

### Quy tắc phân tích ván

- Hàng đợi nền trong bộ nhớ, mỗi lần một ván, đi qua hàng đợi Stockfish sẵn có nên không chặn ván đang chơi. Ván **người với người** tự được phân tích khi kết thúc (không gọi AI); ván đấu máy chỉ phân tích khi người chơi `POST`. Khi server khởi động lại, các bản `PENDING` dở dang chạy tiếp; bước AI dở dang bị bỏ (yêu cầu lại được).
- Đánh giá thế ban đầu và thế sau mỗi nước bằng Stockfish ở độ sâu `ANALYSIS_DEPTH` (mặc định 12). Lỗi engine → `FAILED` kèm lý do trong `error_message`, server không sập.
- Mất điểm của một nước = mức điểm bên vừa đi bị giảm (theo góc nhìn của người đi, ≥ 0); đi đúng nước tốt nhất của máy thì mất 0. Nhãn: `best` (đúng nước máy chọn), `good` (≤ 30), `inaccuracy` thiếu chính xác (30-80), `mistake` sai lầm (80-200), `blunder` sai lầm nghiêm trọng (> 200). `bestSan` là nước tốt nhất của máy tại thế đó.
- Độ chính xác một nước = `100 × e^(−mất điểm / 200)`; độ chính xác của một bên = trung bình các nước của bên đó, làm tròn 1 chữ số (0-100; `null` nếu bên đó chưa đi nước nào).
- Lưu ở bảng `analyses` (mỗi ván một dòng, `game_id` duy nhất): `status`, `engine_depth`, `white_accuracy`, `black_accuracy`, `moves_eval` (JSON `result` ở trên), `ai_feedback` (JSON phần `ai`), `error_message`.
- **AI (Gemini, gọi REST bằng `fetch`)**: chỉ gửi bản tóm tắt gồm kết quả ván, số nước, độ chính xác hai bên và tối đa 5 nước mất điểm nhiều nhất (số nước, SAN, nước tốt hơn, điểm trước/sau); không gửi PGN, không gửi tên hay thông tin cá nhân (chỉ "Trắng"/"Đen"). Prompt lấy từ bảng `prompt_templates` (key `analysis_default`, chứa `{{DATA}}`) nếu có dòng, nếu không dùng mẫu mặc định trong `server/src/ai/feedback.ts`. Kết quả phải là JSON đúng `{ summary, keyMoments[{ply, explanation, suggestion}], tips[≤3] }` (kiểm tra bằng Zod); lỗi thì thử lại 1 lần, vẫn lỗi thì `ai.status = FAILED` và phần Stockfish giữ nguyên. Nước then chốt có `ply` không nằm trong dữ liệu đã gửi bị loại.
- Giới hạn `AI_DAILY_LIMIT` (mặc định 10) lượt gọi AI mỗi người mỗi ngày (theo giờ Việt Nam). Mỗi lượt ghi `ai_usage_logs`: `task = "analysis:<model>"`, `status` `ok`/`error`/`rate_limited`, `tokens` nếu có. Thiếu khóa hoặc `AI_ENABLED=false` thì bỏ qua bước AI.
- Cấu hình `.env`: `ANALYSIS_DEPTH`, `AI_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_DAILY_LIMIT` (xem `server/.env.example`; không commit khóa thật).

### PATCH /api/users/me
Đổi tên hiển thị (username). Cần `Authorization: Bearer <token>`; người chơi và admin đều dùng cho chính mình.

Body: `{ "username": "string" }`, 3-20 ký tự `A-Z a-z 0-9 _` (cùng luật với đăng ký, tự cắt khoảng trắng hai đầu).

- `200`: `{ data: User }` (cùng dạng `user` của `/api/auth/me`, có `username` mới).
- `400 VALIDATION_ERROR`: tên sai luật. `401`: thiếu/sai token.
- `409 USERNAME_TAKEN`: tên đã có người dùng (không phân biệt hoa thường; đổi chỉ khác hoa/thường của chính mình thì được).

Tên mới được dùng ngay: bảng xếp hạng, lịch sử, hồ sơ và mọi truy vấn sau đó đọc thẳng từ DB. **Ván đang chơi:** server cập nhật tên trong bộ nhớ (người chơi của ván đang `WAITING`/`ACTIVE`, hàng đợi ghép trận, `socket.data.user` của mọi socket đang mở của người dùng) và gửi lại `game:state` cho cả hai người chơi, nên đối thủ thấy tên mới ngay. Ván đã kết thúc trước đó giữ nguyên tên lúc chơi trong PGN đã lưu.

### POST /api/users/me/password
Đổi mật khẩu. Cần token. Body: `{ "currentPassword": "string", "newPassword": "string" }`.

- `200`: `{ data: { changed: true } }`. Mật khẩu mới băm bcrypt (cost 10) như đăng ký.
- `400 VALIDATION_ERROR`: `newPassword` dưới 8 ký tự (hoặc trên 72), thiếu trường.
- `400 WRONG_CURRENT_PASSWORD`: mật khẩu hiện tại sai (chỉ trả 400, không tiết lộ thêm; không dùng 401 để client không tự đăng xuất).
- `400 SAME_PASSWORD`: mật khẩu mới trùng mật khẩu hiện tại.
- `401`: thiếu/sai token. `429 TOO_MANY_REQUESTS`: quá 5 lần/phút cho mỗi tài khoản (tính theo user id, không theo IP, kể cả lần sai).

Mật khẩu không bao giờ được ghi vào log. JWT là stateless (không có token_version), nên token của các thiết bị khác vẫn hợp lệ đến khi hết hạn sau khi đổi mật khẩu; đăng nhập mới phải dùng mật khẩu mới.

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

Middleware `requireRole('ADMIN')` trả `403 FORBIDDEN` (`Bạn không có quyền`) khi sai vai trò; được gắn vào toàn bộ `/api/admin/*` (mục 2A).

## 2A. Quản trị `/api/admin` ✅

Mọi đường dẫn yêu cầu đăng nhập và `role = ADMIN` (`requireAuth` + `requireRole('ADMIN')`): không token → `401 UNAUTHORIZED`; người chơi → `403 FORBIDDEN`. Tham số sai (Zod) → `400 VALIDATION_ERROR`. Không bao giờ trả `password_hash`. Danh sách phân trang có dạng `{ items, page, limit, total, totalPages }` (`page` ≥ 1, `limit` 1-100, mặc định 1 và 20). Thời gian là ISO 8601; thống kê theo ngày tính theo múi giờ `Asia/Ho_Chi_Minh`.

**Lỗi riêng của nhóm này**

| HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `CANNOT_TARGET_SELF` | Admin tự khóa / mở khóa chính mình |
| 403 | `CANNOT_TARGET_ADMIN` | Khóa, mở khóa hoặc đặt lại mật khẩu một admin khác (admin được tự đặt lại mật khẩu của mình) |
| 404 | `USER_NOT_FOUND` / `GAME_NOT_FOUND` | Không có người dùng / ván |
| 409 | `ALREADY_LOCKED` / `NOT_LOCKED` | Khóa người đã bị khóa / mở khóa người không bị khóa |
| 409 | `GAME_NOT_CANCELLABLE` | Hủy ván đã `FINISHED` hoặc `ABORTED` |

### GET /api/admin/users

Query: `page`, `limit`, `q` (tìm username hoặc email, không phân biệt hoa thường), `role` (`PLAYER`/`ADMIN`), `status` (`ACTIVE`/`LOCKED`). Sắp xếp theo `id` tăng dần. Mỗi mục: `{ id, username, email, role, elo, status, createdAt, gamesCount }` (`gamesCount` = số ván đã tham gia, cả hai màu).

### POST /api/admin/users/:id/lock

Body `{ "reason": "..." }` (bắt buộc, 1-200 ký tự). Đặt `status = LOCKED` rồi **ngay lập tức**: xử thua ván đang chơi (đối thủ thắng, `reason: "abandoned"`; ván xếp hạng tính Elo như thua bình thường, ván không xếp hạng/đấu máy không đổi Elo), hủy phòng đang chờ, rời hàng chờ ghép nhanh và ngắt mọi socket của người đó. Từ đó đăng nhập, token cũ (`requireAuth`) và bắt tay socket đều bị từ chối `403 ACCOUNT_LOCKED`. Phản hồi `200`: `{ "data": { "id", "status": "LOCKED" } }`.

### POST /api/admin/users/:id/unlock

Body `{ "reason"?: "..." }`. Đặt `status = ACTIVE`. Phản hồi `{ "data": { "id", "status": "ACTIVE" } }`.

### POST /api/admin/users/:id/reset-password

Không có body. Sinh mật khẩu tạm 12 ký tự ngẫu nhiên an toàn (có chữ thường, hoa, số, ký hiệu), lưu bản băm bcrypt. Phản hồi `{ "data": { "id", "tempPassword" } }`: mật khẩu **chỉ trả về đúng một lần này**, không ghi vào log hay audit log; mật khẩu cũ hết hiệu lực.

### GET /api/admin/games

Query: `page`, `limit`, `status` (`WAITING`/`ACTIVE`/`FINISHED`/`ABORTED`), `q` (mã ván hoặc tên người chơi). Mới nhất trước. Mỗi mục: `{ id, white, black, status, mode, timeControl, rated, startedAt, endedAt, createdAt, result, endReason }`; `white`/`black` là `{ id, username, isBot }` hoặc `null` (phòng chờ chưa có đối thủ); `mode` là `PVP` hoặc `PVE`; `result` là `1-0`/`0-1`/`1/2-1/2` hoặc `null`.

### POST /api/admin/games/:id/cancel

Body `{ "reason": "..." }` (bắt buộc, 1-200 ký tự). Chỉ ván `ACTIVE` hoặc `WAITING`: dừng đồng hồ, phát `game:over` với `reason: "cancelled"` cho hai bên (xem `docs/events.md`), **không đổi Elo**, ván chuyển `ABORTED` (`ended_at` có giá trị, `end_reason` để `NULL` vì ràng buộc CSDL không có giá trị `cancelled`; lý do nằm trong audit log) và bị xóa khỏi bộ nhớ ngay. Phản hồi `{ "data": { "id", "status": "ABORTED" } }`.

### GET /api/admin/stats

Phản hồi `{ totalUsers, onlineUsers, totalGames, activeGames, gamesToday, lockedUsers, newUsersByDay, gamesByDay }`. `onlineUsers` = số người có ít nhất một socket. `newUsersByDay` và `gamesByDay` là 14 ngày gần nhất (cũ → mới, ngày không có dữ liệu = 0): `[{ "day": "2026-12-14", "count": 3 }]`. `gamesToday` là ván tạo trong ngày hôm nay.

### GET /api/admin/audit-logs

Query: `page`, `limit`, `action` (`user.lock`, `user.unlock`, `user.reset_password`, `game.cancel`). Mới nhất trước. Mỗi mục: `{ id, action, admin: { id, username } | null, targetType: "user" | "game", targetId, targetName, reason, ip, createdAt }`. Mọi thao tác admin thành công đều được ghi. Bảng `audit_logs` chỉ có `user_id` (admin), `action`, `detail` (JSON), `created_at` nên đối tượng, lý do và IP được lưu trong `detail`: `{ targetType, targetId, targetName, reason, ip }`.

## 3. Chưa làm ⏳ (không còn mục nào)

Quyền: "Đăng nhập" = mọi người dùng đã đăng nhập; "Chủ ván/ADMIN" = người chơi trong ván đó hoặc admin; "ADMIN" = chỉ quản trị viên.

Không còn đường dẫn nào chưa làm trong phạm vi hiện tại.
