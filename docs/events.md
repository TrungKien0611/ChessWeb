# Đặc tả sự kiện Socket.IO

Nguồn: `server/src/realtime/events.ts`, `server/src/realtime/socket.ts`. Cập nhật: 05/12/2026.
Ký hiệu: ✅ đã có trong code · ⏳ chưa làm (dự kiến).

## 1. Kết nối

- Địa chỉ: `http://localhost:4000` (cùng cổng với API). CORS chỉ cho phép `CLIENT_URL` trong `.env`.
- Client gửi JWT lúc bắt tay (token lấy từ `/api/auth/login` hoặc `/register`):

```ts
const socket = io('http://localhost:4000', { auth: { token } });
```

- Server kiểm tra token ngay lúc bắt tay. Hợp lệ thì gắn `socket.data.user = { id, username, email, role, status, elo }` và cho socket vào room `user:<id>` (gửi riêng cho một người, kể cả khi mở nhiều tab).
- Bị từ chối: client nhận `connect_error`, `err.message` là một trong các mã sau.

| Mã (`err.message`) | Khi nào | Tự kết nối lại |
|---|---|---|
| `UNAUTHORIZED` | Không gửi `auth.token` hoặc token rỗng/không phải chuỗi | Không |
| `INVALID_TOKEN` | Token sai chữ ký, hết hạn, sai định dạng, hoặc người dùng không còn | Không |
| `ACCOUNT_LOCKED` | Tài khoản bị khóa | Không |
| `INTERNAL_ERROR` | Lỗi khác khi kiểm tra (ví dụ CSDL) | Không |

- Token chỉ được kiểm tra **một lần lúc bắt tay**. Token hết hạn hoặc tài khoản bị khóa sau khi đã kết nối thì socket đang mở vẫn sống (chưa có cơ chế ngắt).

## 2. Quy ước

- Tên sự kiện: `nhóm:hành_động`, chữ thường, gạch dưới.
- Client gửi: `socket.emit(event, payload, ack)`. `ack` là hàm callback ở tham số cuối.
- Định dạng ack:

| Kết quả | Dạng |
|---|---|
| Thành công | `{ "ok": true, "data": { ... } }` (`data` có thể vắng) |
| Thất bại | `{ "ok": false, "error": { "code": "...", "message": "..." } }` |

- Mọi payload được kiểm tra bằng Zod trước khi xử lý. Sai thì ack `VALIDATION_ERROR`, `message` là các lỗi nối bằng `; `.
- Chỉ truyền `ack` mà không có payload: coi như payload `{}`.
- Zod có biến đổi (cắt khoảng trắng, đổi chữ HOA, giá trị mặc định) nhưng **handler hiện chưa dùng kết quả đã biến đổi**.
- ⚠️ Hiện tại payload hợp lệ của mọi sự kiện bên dưới đều nhận ack `{ ok: false, error: { code: "NOT_IMPLEMENTED", message: "Chưa làm" } }`. Server chưa phát sự kiện nào cho client.
- Kiểu sai (ví dụ `gameId` là chuỗi) trả đúng thông báo "Thiếu ..." của trường đó. Riêng `rated` sai kiểu trả thông báo mặc định của Zod: `Invalid input: expected boolean, received string`.

## 3. Client → Server

### 3.1 Payload (theo Zod schema)

| Sự kiện | Trường | Kiểu | Bắt buộc | Quy tắc | Thông báo lỗi |
|---|---|---|---|---|---|
| `debug:ping` ✅ | (không có) | | | | |
| `room:create` | `timeControl` | string | có | `"3+2"`, `"5+0"` hoặc `"10+0"` | Bộ thời gian không hợp lệ |
| | `color` | string | không | `"white"`, `"black"`, `"random"`; mặc định `random` | Màu quân không hợp lệ |
| | `rated` | boolean | không | mặc định `false` | (mặc định của Zod) |
| `room:join` | `code` | string | có | cắt khoảng trắng, đổi HOA, đúng `^[A-Z0-9]{6}$` | Thiếu mã phòng / Mã phòng gồm 6 ký tự chữ hoặc số |
| `game:rejoin` | `gameId` | number | không | số nguyên dương; bỏ trống thì tìm ván đang chơi của người đó | gameId không hợp lệ / Thiếu gameId |
| `game:move` | `gameId` | number | có | số nguyên dương | Thiếu gameId / gameId không hợp lệ |
| | `from` | string | có | `^[a-h][1-8]$` | Thiếu ô cờ / Ô cờ không hợp lệ |
| | `to` | string | có | `^[a-h][1-8]$` | Thiếu ô cờ / Ô cờ không hợp lệ |
| | `promotion` | string | không | `"q"`, `"r"`, `"b"` hoặc `"n"` | Quân phong cấp không hợp lệ |
| `game:resign` | `gameId` | number | có | số nguyên dương | như trên |
| `game:draw_offer` | `gameId` | number | có | số nguyên dương | như trên |
| `game:draw_respond` | `gameId` | number | có | số nguyên dương | như trên |
| | `accept` | boolean | có | `true` chấp nhận, `false` từ chối | Thiếu accept |
| `chat:send` | `gameId` | number | có | số nguyên dương | như trên |
| | `text` | string | có | cắt khoảng trắng, 1-500 ký tự | Thiếu nội dung / Tin nhắn trống / Tin nhắn tối đa 500 ký tự |

### 3.2 Phản hồi và lỗi

Mọi sự kiện đều có thể trả `VALIDATION_ERROR` (✅) và `INTERNAL_ERROR` (⏳). Cột "Ack thành công" và "Lỗi có thể gặp" là ⏳ dự kiến.

| Sự kiện | Ack hiện tại | Ack thành công (⏳ dự kiến) | Lỗi có thể gặp (⏳ dự kiến) |
|---|---|---|---|
| `debug:ping` ✅ | `ok`, `data: { serverTime }` (ms) | như hiện tại | không |
| `room:create` | `NOT_IMPLEMENTED` | `data: { gameId, code }` | `ALREADY_IN_GAME` |
| `room:join` | `NOT_IMPLEMENTED` | `data: { gameId }` | `NOT_FOUND`, `ROOM_FULL`, `ALREADY_IN_GAME` |
| `game:rejoin` | `NOT_IMPLEMENTED` | `data: GameState` (mục 5) | `NOT_FOUND` |
| `game:move` | `NOT_IMPLEMENTED` | `data: { ply }` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE`, `NOT_YOUR_TURN`, `ILLEGAL_MOVE` |
| `game:resign` | `NOT_IMPLEMENTED` | không có `data` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE` |
| `game:draw_offer` | `NOT_IMPLEMENTED` | không có `data` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE` |
| `game:draw_respond` | `NOT_IMPLEMENTED` | không có `data` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE` |
| `chat:send` | `NOT_IMPLEMENTED` | `data: { id }` | `NOT_FOUND`, `NOT_YOUR_GAME`, `RATE_LIMITED` |

## 4. Server → Client (⏳ chưa làm, tất cả là dự kiến)

Thời gian và đồng hồ tính bằng mili-giây. `serverTime` là `Date.now()` của server lúc gửi.

| Sự kiện | Gửi cho | Payload dự kiến |
|---|---|---|
| `room:created` | Người tạo phòng (mọi tab) | `{ gameId, code, timeControl, color, rated }` |
| `game:start` | Cả hai người khi đủ 2 bên (hoặc người chơi khi bắt đầu đấu máy) | `GameState` |
| `game:state` | Người vừa gửi `game:rejoin` | `GameState` |
| `game:move_ok` | Cả hai người | `{ gameId, ply, san, uci, fen, turn, clocks, serverTime }` |
| `game:move_rejected` | Người đi sai | `{ gameId, fen, reason }` (kèm ack `ILLEGAL_MOVE`; `fen` để client đặt lại bàn cờ) |
| `game:clock` | Cả hai người | `{ gameId, turn, clocks, serverTime }` (đồng bộ lại đồng hồ) |
| `game:over` | Cả hai người | `{ gameId, result, endReason, elo }` |
| `opponent:presence` | Người còn lại | `{ gameId, online }` |
| `chat:message` | Cả hai người | `{ id, gameId, senderId, senderName, text, createdAt }` |
| `game:draw_offered` | Người còn lại | `{ gameId, by }` |

Giá trị:
- `turn`: `"w"` hoặc `"b"`. `clocks`: `{ white, black }`.
- `result`: `WHITE_WIN`, `BLACK_WIN` hoặc `DRAW`.
- `endReason`: `checkmate`, `timeout`, `resign`, `stalemate`, `insufficient_material`, `threefold`, `fifty_move`, `agreement`.
- `elo`: `{ white: { before, after }, black: { before, after } }`, hoặc `null` nếu ván không tính Elo.
- `by`: `"white"` hoặc `"black"`. `online`: boolean.
- `createdAt`: chuỗi ISO 8601.

## 5. `GameState` (⏳ dự kiến)

```json
{
  "gameId": 12,
  "mode": "PVP",
  "status": "ACTIVE",
  "color": "white",
  "fen": "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
  "moves": [{ "ply": 1, "san": "e4", "uci": "e2e4" }],
  "turn": "b",
  "clocks": { "white": 178000, "black": 180000 },
  "players": {
    "white": { "id": 2, "username": "player1", "elo": 1200 },
    "black": { "id": 3, "username": "player2", "elo": 1200 }
  },
  "serverTime": 1764662400000
}
```

`color` là màu của người nhận. Đấu máy: bên của máy có `players.<màu>` là `null`.

## 6. Mã lỗi

| Mã | Dùng ở | Khi nào | Trạng thái |
|---|---|---|---|
| `UNAUTHORIZED` | Bắt tay | Không gửi token | ✅ |
| `INVALID_TOKEN` | Bắt tay | Token sai/hết hạn/người dùng không còn | ✅ |
| `ACCOUNT_LOCKED` | Bắt tay | Tài khoản bị khóa | ✅ |
| `INTERNAL_ERROR` | Bắt tay, ack | Lỗi máy chủ | ✅ bắt tay · ⏳ ack |
| `VALIDATION_ERROR` | Ack | Payload sai Zod | ✅ |
| `NOT_IMPLEMENTED` | Ack | Sự kiện chưa làm (tạm thời) | ✅ |
| `NOT_FOUND` | Ack | Không có ván hoặc phòng | ⏳ |
| `ROOM_FULL` | Ack | Phòng đã đủ người hoặc không còn chờ | ⏳ |
| `ALREADY_IN_GAME` | Ack | Người chơi đang có ván khác | ⏳ |
| `NOT_YOUR_GAME` | Ack | Người gửi không thuộc ván | ⏳ |
| `NOT_YOUR_TURN` | Ack | Chưa đến lượt | ⏳ |
| `GAME_NOT_ACTIVE` | Ack | Ván chưa bắt đầu hoặc đã kết thúc | ⏳ |
| `ILLEGAL_MOVE` | Ack | Nước đi sai luật | ⏳ |
| `RATE_LIMITED` | Ack | Gửi quá nhanh (chat) | ⏳ |
