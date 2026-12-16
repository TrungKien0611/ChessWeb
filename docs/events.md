# Đặc tả sự kiện Socket.IO

Nguồn: `server/src/realtime/events.ts`, `server/src/realtime/socket.ts`, `server/src/game/GameService.ts`. Cập nhật: 15/12/2026.
Ký hiệu: ✅ đã có trong code · ⏳ chưa làm (dự kiến).

## 1. Kết nối

- Địa chỉ: `http://localhost:4000` (cùng cổng với API). CORS chỉ cho phép `CLIENT_URL` trong `.env`.
- Client gửi JWT lúc bắt tay (token lấy từ `/api/auth/login` hoặc `/register`):

```ts
const socket = io('http://localhost:4000', { auth: { token } });
```

- Server kiểm tra token ngay lúc bắt tay. Hợp lệ thì gắn `socket.data.user = { id, username, email, role, status, elo }` và cho socket vào room `user:<id>` (gửi riêng cho một người, kể cả khi mở nhiều tab). Nếu người đó đang có ván chờ/đang chơi, socket cũng vào room `game:<id>` của ván.
- Bị từ chối: client nhận `connect_error`, `err.message` là một trong các mã sau.

| Mã (`err.message`) | Khi nào | Tự kết nối lại |
|---|---|---|
| `UNAUTHORIZED` | Không gửi `auth.token` hoặc token rỗng/không phải chuỗi | Không |
| `INVALID_TOKEN` | Token sai chữ ký, hết hạn, sai định dạng, hoặc người dùng không còn | Không |
| `ACCOUNT_LOCKED` | Tài khoản bị khóa | Không |
| `INTERNAL_ERROR` | Lỗi khác khi kiểm tra (ví dụ CSDL) | Không |

- Token chỉ được kiểm tra **một lần lúc bắt tay**. Token hết hạn sau khi đã kết nối thì socket đang mở vẫn sống đến khi kết nối lại (lúc đó bị `INVALID_TOKEN`). Riêng khóa tài khoản: server chủ động ngắt mọi socket của người đó (xem mục 13).

## 2. Quy ước

- Tên sự kiện: `nhóm:hành_động`, chữ thường, gạch dưới.
- Client gửi: `socket.emit(event, payload, ack)`. `ack` là hàm callback ở tham số cuối.
- Định dạng ack:

| Kết quả | Dạng |
|---|---|
| Thành công | `{ "ok": true, "data": { ... } }` (`data` có thể vắng) |
| Thất bại | `{ "ok": false, "error": { "code": "...", "message": "..." } }` |

- Mọi payload được kiểm tra bằng Zod trước khi xử lý, handler nhận kết quả đã biến đổi (cắt khoảng trắng, đổi HOA, giá trị mặc định). Sai thì ack `VALIDATION_ERROR`, `message` là các lỗi nối bằng `; `.
- Chỉ truyền `ack` mà không có payload: coi như payload `{}`.
- Sự kiện chưa làm: payload hợp lệ nhận ack `NOT_IMPLEMENTED`. Hiện đã làm hết các sự kiện client → server ở mục 3.1.
- Mọi thao tác trong **một ván** (nước đi, hết giờ, đầu hàng, xin hòa...) được server xử lý **tuần tự** theo `gameId`.
- Đồng hồ và mọi thời điểm do **server** quyết định (`Date.now()` của server). Client không gửi thời gian.

## 3. Client → Server

### 3.1 Payload (theo Zod schema)

| Sự kiện | Trường | Kiểu | Bắt buộc | Quy tắc | Thông báo lỗi |
|---|---|---|---|---|---|
| `debug:ping` ✅ | (không có) | | | | |
| `pve:start` ✅ | `level` | string | có | `"easy"`, `"medium"`, `"hard"` | Mức độ không hợp lệ |
| | `color` | string | không | `"white"`, `"black"`, `"random"`; mặc định `random` | Màu quân không hợp lệ |
| | `timeControl` | string | có | như `room:create` | Bộ thời gian không hợp lệ |
| `room:create` ✅ | `timeControl` | string | có | `"3+2"`, `"5+0"`, `"10+0"` (dạng `phút+giây thưởng`). Khi `NODE_ENV` khác `production` còn có `"0.1+0"` (6 giây, chỉ để kiểm thử) | Bộ thời gian không hợp lệ |
| | `color` | string | không | `"white"`, `"black"`, `"random"`; mặc định `random` | Màu quân không hợp lệ |
| | `rated` | boolean | không | mặc định `false` | (mặc định của Zod) |
| `room:join` ✅ | `code` | string | có | cắt khoảng trắng, đổi HOA, đúng `^[A-Z0-9]{6}$` | Thiếu mã phòng / Mã phòng gồm 6 ký tự chữ hoặc số |
| `room:cancel` ✅ | không có payload | | | | |
| `game:rejoin` ✅ | `gameId` | number | không | số nguyên dương; bỏ trống thì tìm ván đang chơi của người đó | gameId không hợp lệ / Thiếu gameId |
| `game:move` ✅ | `gameId` | number | có | số nguyên dương | Thiếu gameId / gameId không hợp lệ |
| | `from` | string | có | `^[a-h][1-8]$` | Thiếu ô cờ / Ô cờ không hợp lệ |
| | `to` | string | có | `^[a-h][1-8]$` | Thiếu ô cờ / Ô cờ không hợp lệ |
| | `promotion` | string | không | `"q"`, `"r"`, `"b"` hoặc `"n"` | Quân phong cấp không hợp lệ |
| `game:resign` ✅ | `gameId` | number | có | số nguyên dương | như trên |
| `game:offer_draw` ✅ | `gameId` | number | có | số nguyên dương | như trên |
| `game:accept_draw` ✅ | `gameId` | number | có | số nguyên dương | như trên |
| `game:decline_draw` ✅ | `gameId` | number | có | số nguyên dương | như trên |
| `queue:join` ✅ | `timeControl` | string | có | `"3+2"`, `"5+0"` hoặc `"10+0"` (và `"0.1+0"` khi chạy dev) | Bộ thời gian không hợp lệ |
| `queue:leave` ✅ | không có | | | | |
| `chat:send` ✅ | `gameId` | number | có | số nguyên dương | như trên |
| | `text` | string | có | cắt khoảng trắng, 1-200 ký tự | Thiếu nội dung / Tin nhắn trống / Tin nhắn tối đa 200 ký tự |

> Đổi so với bản 05/12: `game:draw_offer` và `game:draw_respond { accept }` được thay bằng ba sự kiện `game:offer_draw`, `game:accept_draw`, `game:decline_draw`.

### 3.2 Phản hồi và lỗi

Mọi sự kiện đều có thể trả `VALIDATION_ERROR` và `INTERNAL_ERROR` (lỗi máy chủ, ví dụ ghi CSDL thất bại; khi đó trạng thái ván được hoàn lại như chưa xảy ra gì).

| Sự kiện | Ack thành công | Lỗi có thể gặp |
|---|---|---|
| `debug:ping` ✅ | `data: { serverTime }` (ms) | không |
| `pve:start` ✅ | `data: { gameId }` (đồng thời phát `game:start`; ván ACTIVE ngay) | `ALREADY_IN_GAME`, `ALREADY_IN_QUEUE`, `ENGINE_UNAVAILABLE` |
| `room:create` ✅ | `data: { gameId, code }` | `ALREADY_IN_GAME`, `ALREADY_IN_QUEUE` |
| `room:join` ✅ | `data: { gameId }` | `NOT_FOUND`, `ROOM_FULL`, `CANNOT_JOIN_OWN_ROOM`, `ALREADY_IN_GAME`, `ALREADY_IN_QUEUE` |
| `room:cancel` ✅ | không có `data` | `NOT_FOUND` (không có phòng đang chờ) |
| `game:rejoin` ✅ | `data: GameState` (đồng thời server gửi `game:state`) | `NOT_FOUND`, `NOT_YOUR_GAME` |
| `game:move` ✅ | `data: { ply }` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE`, `NOT_YOUR_TURN`, `ILLEGAL_MOVE` |
| `game:resign` ✅ | không có `data` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE` |
| `game:offer_draw` ✅ | không có `data` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE`, `DRAW_PENDING`, `DRAW_OFFER_LIMIT` |
| `game:accept_draw` ✅ | không có `data` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE`, `NO_DRAW_OFFER` |
| `game:decline_draw` ✅ | không có `data` | như `game:accept_draw` |
| `queue:join` ✅ | `data: { timeControl, matched }` (`matched: true` nếu ghép được ngay) | `ALREADY_IN_GAME`, `ALREADY_IN_QUEUE` |
| `queue:leave` ✅ | `data: { left }` (`false` nếu vốn không ở trong hàng chờ) | không |
| `chat:send` ✅ | `data: { at }` | `NOT_FOUND`, `NOT_YOUR_GAME`, `GAME_NOT_ACTIVE` (phòng chưa có đối thủ), `CHAT_DISABLED` (ván đấu máy), `RATE_LIMITED`, `VALIDATION_ERROR` |

Khi `game:move` bị từ chối vì lỗi luật/lượt (mã thuộc `GameError`) và người gửi thuộc ván, server còn gửi riêng cho người đó sự kiện `game:move_rejected` (mục 4).

## 4. Server → Client

Thời gian và đồng hồ tính bằng mili-giây. `serverTime` là `Date.now()` của server lúc gửi.
Sự kiện của ván gửi vào room `game:<id>` (cả hai người, mọi tab), trừ khi ghi khác.

| Sự kiện | Gửi cho | Payload | Trạng thái |
|---|---|---|---|
| `game:start` | Mỗi người chơi, qua room `user:<id>`, khi người thứ hai vào phòng | `GameState` (mục 5), `color` là màu của người nhận | ✅ |
| `game:move_ok` | Cả hai người | `{ gameId, ply, san, uci, fen, turn, clocks, isCheck, isGameOver, gameOverReason?, serverTime }` | ✅ |
| `game:move_rejected` | Chỉ người đi sai (socket gửi) | `{ gameId, fen, code, reason }`. `fen` là thế cờ hiện tại của server để client đặt lại bàn cờ | ✅ |
| `game:over` | Cả hai người | `{ gameId, result, reason, winner, clocks, elo, serverTime }` | ✅ |
| `game:draw_offered` | Cả hai người | `{ gameId, by }` | ✅ |
| `game:draw_declined` | Cả hai người | `{ gameId, by }` (`by` = bên từ chối) | ✅ |
| `game:draw_cancelled` | Cả hai người | `{ gameId }` (lời xin hòa hết hiệu lực vì có nước đi) | ✅ |
| `game:state` | Chính socket vừa kết nối (nếu người dùng đang có ván/phòng) hoặc vừa gửi `game:rejoin` | `GameState` (mục 5), `status` là `WAITING`, `ACTIVE` hoặc `FINISHED` | ✅ |
| `game:aborted` | Người chơi (room ván) | `{ gameId, code: "ENGINE_ERROR", message, serverTime }`. Ván đấu máy bị hủy vì Stockfish lỗi (mục 12). Không có `game:over` | ✅ |
| `opponent:presence` | Đối thủ của người đổi trạng thái (qua room `user:<id>`) | `{ gameId, online, graceMs?, serverTime }`. `graceMs` (chỉ khi `online: false`) = thời gian chờ trước khi xử thua do bỏ ván | ✅ |
| `queue:waiting` | Mọi tab của người vừa vào hàng chờ (qua room `user:<id>`) | `{ timeControl, serverTime }` | ✅ |
| `queue:left` | Mọi tab của người rời hàng chờ (qua room `user:<id>`) | `{ timeControl, reason }`. `reason`: `left` (tự bấm rời), `offline` (mất hết socket), `error` (ghép được nhưng tạo ván lỗi) | ✅ |
| `chat:message` | Cả hai người | `{ gameId, from: { id, username }, text, at }` (`at` = giờ server, ms) | ✅ |

Giá trị:
- `turn`: `"w"` hoặc `"b"` (lượt của **bên kế tiếp**). `clocks`: `{ white, black }`, thời gian còn lại tại `serverTime`.
- `gameOverReason` (trong `game:move_ok`, chỉ khi ván kết thúc ngay sau nước này): `checkmate`, `stalemate`, `insufficient_material`, `threefold`, `fifty_move`.
- `game:over.result`: `null` khi `reason = "cancelled"`; ngược lại `"1-0"` (trắng thắng), `"0-1"` (đen thắng) hoặc `"1/2-1/2"` (hòa).
- `game:over.reason`: `checkmate`, `stalemate`, `insufficient_material`, `threefold`, `fifty_move`, `timeout`, `resign`, `agreement`, `abandoned`, `cancelled` (admin hủy ván: `result` và `winner` là `null`, `elo` là `null`, không đổi Elo).
- `game:over.winner`: `"white"`, `"black"` hoặc `null` (hòa).
- `game:over.elo`: `null` với ván không xếp hạng; ván xếp hạng là `{ white: { before, after, delta }, black: { before, after, delta } }` (`delta = after - before`). Elo đã được lưu cùng transaction với kết quả ván trước khi phát sự kiện. `game:state` của ván đã kết thúc cũng có trường `elo` cùng dạng (các trạng thái khác là `null`).
- `by`: `"white"` hoặc `"black"`.
- Khi nước đi kết thúc ván, server phát `game:move_ok` trước rồi `game:over`. `game:over` được phát **đúng một lần** cho mỗi ván.
- Không có sự kiện `game:clock` riêng: đồng hồ nằm trong `game:start`, `game:move_ok` và `game:over`. Client tự đếm ngược giữa các sự kiện (xem mục 7).

## 5. `GameState` (payload của `game:start`, `game:state`)

```json
{
  "gameId": 12,
  "mode": "PVP",
  "engine": null,
  "status": "ACTIVE",
  "color": "white",
  "fen": "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
  "moves": [{ "ply": 1, "san": "e4", "uci": "e2e4" }],
  "turn": "b",
  "clocks": { "white": 178000, "black": 180000 },
  "drawOfferBy": null,
  "result": null,
  "reason": null,
  "players": {
    "white": { "id": 2, "username": "player1", "elo": 1200 },
    "black": { "id": 3, "username": "player2", "elo": 1200 }
  },
  "timeControl": "3+2",
  "rated": false,
  "elo": null,
  "roomCode": null,
  "chat": [],
  "opponentOnline": true,
  "abandonTimeoutMs": 60000,
  "opponentGraceMsLeft": null,
  "serverTime": 1764662400000
}
```

`color` là màu của người nhận. `drawOfferBy`: bên đang xin hòa (`"white"`/`"black"`) hoặc `null`. `result`, `reason`: có giá trị khi ván đã kết thúc. `chat`: tối đa 50 tin gần nhất, mỗi tin có dạng như `chat:message` (xem mục 11). `roomCode`: mã phòng, chỉ có khi `status` là `WAITING` (để chủ phòng khôi phục khung "đang chờ đối thủ"), ngược lại `null`. `opponentOnline`: đối thủ còn socket nào đang mở không; `abandonTimeoutMs`: tổng thời gian chờ trước khi xử thua do bỏ ván. Khi `opponentOnline` là `false`, `opponentGraceMsLeft` là số mili-giây còn lại trước khi họ bị xử thua do bỏ ván. Đấu máy: `mode` là `"PVE"`, `rated` luôn `false`, bên của máy có `players.<màu>` là `null` và `engine` là `{ color, level, name }` (`color` = màu của máy, `level` = `easy`/`medium`/`hard`, `name` = `"Stockfish (Dễ)"`, `"Stockfish (Trung bình)"` hoặc `"Stockfish (Khó)"`); ván PvP có `engine: null`. Với ván máy, `opponentOnline` luôn `true` và không bao giờ có `opponent:presence`. `status` còn có thể là `ABORTED` nhưng ván bị hủy không được gửi lại qua `game:rejoin` (trả `NOT_FOUND`).

## 6. Mã lỗi

| Mã | Dùng ở | Khi nào | Trạng thái |
|---|---|---|---|
| `UNAUTHORIZED` | Bắt tay | Không gửi token | ✅ |
| `INVALID_TOKEN` | Bắt tay | Token sai/hết hạn/người dùng không còn | ✅ |
| `ACCOUNT_LOCKED` | Bắt tay | Tài khoản bị khóa | ✅ |
| `INTERNAL_ERROR` | Bắt tay, ack | Lỗi máy chủ | ✅ |
| `VALIDATION_ERROR` | Ack | Payload sai Zod | ✅ |
| `NOT_IMPLEMENTED` | Ack | Sự kiện chưa làm (tạm thời) | ✅ |
| `NOT_FOUND` | Ack | Không có ván hoặc phòng | ✅ |
| `ROOM_FULL` | Ack | Phòng đã đủ người hoặc không còn chờ | ✅ |
| `CANNOT_JOIN_OWN_ROOM` | Ack | Vào phòng do chính mình tạo | ✅ |
| `ALREADY_IN_GAME` | Ack | Người chơi đang có ván hoặc phòng chờ khác | ✅ |
| `NOT_YOUR_GAME` | Ack | Người gửi không thuộc ván | ✅ |
| `NOT_YOUR_TURN` | Ack | Chưa đến lượt | ✅ |
| `GAME_NOT_ACTIVE` | Ack | Ván chưa bắt đầu hoặc đã kết thúc (kể cả nước đến sau khi đã hết giờ) | ✅ |
| `ILLEGAL_MOVE` | Ack | Nước đi sai luật, thiếu/thừa quân phong cấp | ✅ |
| `DRAW_PENDING` | Ack | Đang có lời xin hòa chưa được trả lời | ✅ |
| `DRAW_OFFER_LIMIT` | Ack | Bên này đã xin hòa ở số nước hiện tại, phải đi thêm một nước mới xin lại được | ✅ |
| `NO_DRAW_OFFER` | Ack | Không có lời xin hòa của đối thủ để chấp nhận/từ chối | ✅ |
| `RATE_LIMITED` | Ack | Gửi quá nhanh (chat: tối đa 5 tin / 10 giây / người) | ✅ |
| `ENGINE_UNAVAILABLE` | Ack | `pve:start` khi chưa cấu hình `STOCKFISH_PATH` hoặc Stockfish không chạy được | ✅ |
| `CHAT_DISABLED` | Ack | `chat:send` trong ván đấu máy | ✅ |
| `ALREADY_IN_QUEUE` | Ack | Đang ở hàng chờ ghép nhanh (vào hàng chờ lần nữa, hoặc tạo/vào phòng riêng) | ✅ |

## 7. Đồng hồ

- Bộ thời gian `"<phút>+<giây thưởng>"`: `3+2` = 180 000 ms, cộng 2 000 ms sau mỗi nước đi của người đó. `0.1+0` = 6 000 ms (chỉ môi trường không phải production).
- Server lưu `time[white]`, `time[black]` (còn lại tại lúc ghi) và `turn_started_at`. Bên đang đi còn lại `time − (now − turn_started_at)`; bên kia đứng yên.
- **Cách tính giờ đơn giản đã chọn:** đồng hồ của bên đi trước (thường là Trắng) chạy **ngay từ lúc `game:start`**, tức là nước đầu tiên cũng bị tính giờ. Không có giai đoạn "chưa tính giờ" cho nước đầu.
- Khi nhận nước đi hợp lệ: `đã dùng = now − turn_started_at`; trừ vào đồng hồ người vừa đi, cộng giây thưởng, đặt `turn_started_at = now`, hủy hẹn giờ cũ và đặt hẹn giờ mới (`setTimeout`) cho bên kia.
- **Hết giờ:** hẹn giờ nổ thì ván kết thúc với `reason: "timeout"`. Nếu đối thủ còn tốt, xe hoặc hậu, hoặc từ hai quân nhẹ (mã/tượng) trở lên thì đối thủ thắng; ngược lại hòa (`1/2-1/2`). Nước đi đến đúng lúc đã hết giờ (hẹn giờ chưa kịp chạy) cũng bị xử hết giờ và trả `GAME_NOT_ACTIVE`.
- **Mất kết nối:** ván và đồng hồ vẫn chạy (xem mục 10).
- Client gửi gì cũng không ảnh hưởng đồng hồ. Số hiển thị ở client chỉ là ước tính từ `clocks` và `serverTime` của sự kiện gần nhất.

## 8. Kết thúc ván

Mọi cách kết thúc đều phát `game:over` một lần, rồi từ chối mọi `game:move`, `game:resign`, `game:offer_draw`, `game:accept_draw`, `game:decline_draw` với `GAME_NOT_ACTIVE`.

| Cách | `result` | `reason` | `winner` |
|---|---|---|---|
| Chiếu hết | bên vừa đi thắng | `checkmate` | bên vừa đi |
| Hết nước đi, thiếu quân, lặp 3 lần, 50 nước | `1/2-1/2` | `stalemate`, `insufficient_material`, `threefold`, `fifty_move` | `null` |
| Hết giờ | thắng hoặc hòa (mục 7) | `timeout` | đối thủ hoặc `null` |
| Đầu hàng (`game:resign`) | đối thủ thắng | `resign` | đối thủ |
| Offline liên tục quá `ABANDON_TIMEOUT_MS` | đối thủ thắng | `abandoned` | đối thủ |
| Thỏa thuận hòa | `1/2-1/2` | `agreement` | `null` |

**Xin hòa:** `game:offer_draw` → cả hai nhận `game:draw_offered`. Bên kia gửi `game:accept_draw` (ván hòa) hoặc `game:decline_draw` (cả hai nhận `game:draw_declined`). Mỗi bên chỉ xin một lần ở mỗi số nước đã đi (`DRAW_OFFER_LIMIT`); đang có lời xin chưa trả lời thì không xin thêm (`DRAW_PENDING`); không tự chấp nhận lời của mình (`NO_DRAW_OFFER`). Bất kỳ nước đi nào cũng hủy lời xin hòa đang chờ và phát `game:draw_cancelled`.

## 9. Lưu CSDL

| Thời điểm | Ghi vào |
|---|---|
| `room:create` | `games`: dòng mới `WAITING` (có `room_code`, người tạo ở cột `white_id` hoặc `black_id`). **`gameId` chính là `games.id`** |
| Người thứ hai vào (`game:start`) | `games`: `ACTIVE`, đủ `white_id`/`black_id`, `started_at`, đồng hồ, `turn_started_at` |
| Mỗi nước đi | `moves` (ply, san, uci, `fen_after`, `time_spent_ms`, `clock_after_ms`) và `games` (fen, đồng hồ, `turn_started_at`) trong **một transaction** |
| Ván kết thúc | `games`: `FINISHED`, `result` (`WHITE_WIN`/`BLACK_WIN`/`DRAW`), `end_reason`, `pgn` (có tiêu đề), `ended_at`, `turn_started_at = null`. Nếu kết thúc bằng nước đi thì nằm trong transaction của nước đó |
| `pve:start` | `games`: dòng mới **ACTIVE ngay**, `mode = 'PVE'`, `engine_level` (`EASY`/`MEDIUM`/`HARD`), người chơi ở `white_id` hoặc `black_id`, **bên của máy để `NULL`**, `is_rated = false`, `started_at`, đồng hồ. Các nước đi, kết thúc, khôi phục giống ván PvP |
| Người tạo ngắt kết nối khi phòng còn chờ | `games`: `ABORTED`, `ended_at` |
| Server khởi động | Phòng `WAITING` còn sót chuyển `ABORTED`. Ván `ACTIVE` được nạp lại vào bộ nhớ (mục 10) |
| Bỏ ván | như mọi cách kết thúc: `end_reason = 'abandoned'`. CSDL cũ cần chạy `database/migrations/002_end_reason_abandoned.sql` để ràng buộc `games_end_reason_chk` chấp nhận giá trị này |

Ghi CSDL thất bại thì trạng thái trong bộ nhớ được hoàn lại, ack `INTERNAL_ERROR`, không phát sự kiện. Elo: xem `docs/api.md` (mục Elo); ván không xếp hạng và ván đấu máy không đổi Elo.

Ánh xạ kết quả: socket dùng `1-0`/`0-1`/`1/2-1/2`, CSDL dùng `WHITE_WIN`/`BLACK_WIN`/`DRAW`.

## 10. Vào lại ván, hiện diện, khôi phục

Cấu hình (`server/.env`): `ABANDON_TIMEOUT_MS` (mặc định 60000), `WAITING_GRACE_MS` (mặc định 30000).

- **Khi socket kết nối:** nếu người dùng đang có ván `WAITING`/`ACTIVE`, server cho socket vào room `game:<id>` và gửi `game:state`. Khi người dùng đổi tên (`PATCH /api/users/me`) lúc đang có ván, server gửi lại `game:state` cho cả hai người chơi với tên mới. Nhiều tab cùng tài khoản: tab nào kết nối cũng vào room và nhận mọi sự kiện của ván.
- **`game:rejoin { gameId? }`:** người thuộc ván được vào lại room và nhận `game:state` (đồng thời `data` của ack là chính `GameState`). Không gửi `gameId` thì dùng ván hiện tại của họ. Ván đã kết thúc (còn trong bộ nhớ khoảng 5 phút): `game:state` có `status: "FINISHED"`, `result`, `reason`, kèm một `game:over` gửi riêng socket đó. Lỗi: `NOT_FOUND` (không có ván, hoặc không có ván hiện tại), `NOT_YOUR_GAME`.
- **Đồng hồ** trong `game:state` đã tính tại thời điểm gửi (`serverTime`), nên bên đang đi đã bị trừ thời gian offline.
- **Presence:** khi người chơi mất **hết** socket, đối thủ nhận `opponent:presence { online: false, graceMs }`; kết nối lại (hoặc `game:rejoin`) thì đối thủ nhận `online: true`. Offline liên tục quá `ABANDON_TIMEOUT_MS` thì người đó thua, `game:over` với `reason: "abandoned"`. Kết nối lại trước hạn thì hủy hẹn giờ.
- **Phòng chờ:** để hủy phòng chủ động, gửi `room:cancel`. Chủ phòng mất hết socket thì phòng được giữ `WAITING_GRACE_MS`; kết nối lại trong thời gian đó nhận `game:state` (`status: "WAITING"`, `roomCode`), quá hạn thì phòng bị hủy (`ABORTED`).
- **Khởi động lại server:** các ván `ACTIVE` được nạp từ CSDL (thế cờ dựng lại từ các nước đi, đồng hồ lấy từ cột `white_time_ms`/`black_time_ms`; thời gian server tắt không bị trừ). Lúc này chưa ai kết nối nên cả hai bên bắt đầu ở trạng thái offline và có hẹn giờ bỏ ván như trên.

## 11. Ghép nhanh và chat

**Ghép nhanh** (`game/MatchQueue.ts`)
- `queue:join { timeControl }`: lỗi `ALREADY_IN_GAME` nếu đang có ván hoặc phòng chờ, `ALREADY_IN_QUEUE` nếu đã ở trong hàng chờ. Chưa có đối thủ thì người này vào hàng chờ và nhận `queue:waiting`.
- Có người thứ hai **cùng bộ thời gian** và khác tài khoản thì ghép ngay: chọn người có Elo gần nhất, bằng nhau thì người vào trước (vì ghép ngay nên mỗi bộ thời gian thường chỉ có tối đa một người chờ; chưa nới khoảng Elo theo thời gian). Ván được tạo bằng đúng đường của `room:create`/`room:join` (`rated: true`, màu ngẫu nhiên), cả hai nhận `game:start`.
- `queue:leave`: rời hàng chờ. Người dùng mất **hết** socket cũng tự rời (`queue:left` với `reason: "offline"`). Đang ở hàng chờ thì không tạo/vào phòng riêng được.
- Hàng chờ chỉ nằm trong bộ nhớ: server khởi động lại là mất.

**Chat** (`chat:send`)
- Chỉ người thuộc ván được gửi (`NOT_YOUR_GAME`); ván đang chờ đối thủ trả `GAME_NOT_ACTIVE`. Ván đã kết thúc vẫn chat được trong lúc ván còn trong bộ nhớ (khoảng 5 phút).
- `text`: cắt khoảng trắng đầu cuối, xuống dòng/tab thành dấu cách, bỏ ký tự điều khiển và ký tự định hướng/vô hình, còn lại 1-200 ký tự. Rỗng sau khi làm sạch hoặc quá dài: `VALIDATION_ERROR`.
- Giới hạn tần suất: tối đa 5 tin trong 10 giây cho mỗi người, vượt thì `RATE_LIMITED` (tin đó không được lưu hay phát).
- Server lưu 50 tin gần nhất của mỗi ván trong bộ nhớ (chưa lưu CSDL) và đưa vào `game:state`/`game:start` (trường `chat`) để vào lại ván vẫn thấy. Client hiển thị `text` dưới dạng văn bản thuần.

## 12. Đấu máy (Stockfish)

Dùng lại `engine/stockfish.ts` (một tiến trình Stockfish dùng chung, các yêu cầu xếp hàng) và toàn bộ vòng đời ván của PvP (đồng hồ, kết thúc, lưu CSDL, vào lại ván, khôi phục sau khi server khởi động lại). Mã nằm ở `game/GameService.ts` (`startVsEngine`, `botTurn`) và cấu hình ở `game/engineLevels.ts`.

**Mức độ** (chỉnh trong `engineLevels.ts`; mỗi nước chọn ngẫu nhiên một Skill Level trong khoảng):

| `level` | Tên hiển thị | Skill Level | Thời gian nghĩ tối đa |
|---|---|---|---|
| `easy` | Stockfish (Dễ) | 1-3 | 200 ms |
| `medium` | Stockfish (Trung bình) | 8-10 | 600 ms |
| `hard` | Stockfish (Khó) | 16-18 | 1200 ms |

**`pve:start { level, color, timeControl }`**: kiểm tra `ALREADY_IN_GAME`/`ALREADY_IN_QUEUE` như `room:create`, kiểm tra Stockfish chạy được (`ENGINE_UNAVAILABLE` nếu không), tạo ván ACTIVE ngay (không có phòng chờ, không có mã phòng) rồi gửi `game:start` cho người chơi. Người cầm Đen thì máy đi ngay sau `game:start`. `rated` luôn `false`.

**Lượt của máy**
- Sau mỗi nước của người (hoặc sau `game:start`, `game:rejoin`, khởi động lại server) nếu đến lượt máy thì server lấy FEN của ván, gọi `bestMove` và chờ thêm độ trễ ngẫu nhiên 300-800 ms (chạy song song với lúc nghĩ). Mỗi ván chỉ có tối đa một lượt nghĩ cùng lúc.
- Nước của máy đi qua `GameSession.playBotMove` → cùng đường kiểm tra như người (đúng lượt, nước hợp lệ), rồi cùng đường lưu CSDL và `game:move_ok`. Nếu trong lúc nghĩ ván đã đổi (người đầu hàng, hết giờ...) thì nước đó bị bỏ.
- Đồng hồ: máy bị tính giờ theo thời gian thật (gồm cả thời gian nghĩ và độ trễ), có cộng giây thưởng như người. Thời gian nghĩ bị giới hạn ≤ 1/4 thời gian còn lại của máy nên máy không hết giờ vì suy nghĩ. Người hết giờ thì máy thắng (`timeout`).
- Máy luôn online (không có `opponent:presence`). Người mất hết socket thì áp dụng đếm giờ bỏ ván như PvP (`abandoned`).
- Máy không chat (`chat:send` → `CHAT_DISABLED`) và không xin hòa. Người gửi `game:offer_draw` thì server phát `game:draw_offered` rồi ngay sau đó `game:draw_declined { by: <màu của máy> }`: máy **luôn từ chối**.

**Lỗi Stockfish:** lỗi engine thì thử lại 1 lần (engine tự khởi động lại khi tiến trình chết). Vẫn lỗi (hoặc engine trả nước không hợp lệ) thì ván chuyển sang `ABORTED` (`ended_at`, không có kết quả, không đổi Elo, thắng/thua) và server phát `game:aborted`. Server không bị sập.

**Kết quả và thống kê:** ván máy không xếp hạng: không đổi Elo, không ghi `rating_history`, không đổi `users.wins/draws/losses` (nên không vào bảng xếp hạng). Ván máy **có** được đếm vào số ván/thắng/hòa/thua của Dashboard và Hồ sơ (các số này đếm mọi ván đã kết thúc). Trong lịch sử và xem lại ván, đối thủ là `{ id: null, username: "Stockfish (Dễ)", elo: null, isBot: true }` (xem `docs/api.md`).

## 13. Tác động của quản trị viên

- **Hủy ván** (`POST /api/admin/games/:id/cancel`): server dừng đồng hồ, phát `game:over { gameId, result: null, reason: "cancelled", winner: null, clocks, elo: null, serverTime }` tới room ván (và tới chủ phòng nếu phòng còn đang chờ), rồi xóa ván khỏi bộ nhớ. Không đổi Elo. Sau đó `game:move` và các lệnh khác của ván đó trả lỗi như ván không tồn tại; người chơi tạo/vào ván mới được ngay.
- **Khóa tài khoản** (`POST /api/admin/users/:id/lock`): server ngắt mọi socket của người đó (client thấy `disconnect` với lý do `io server disconnect`, không tự kết nối lại), ván đang chơi kết thúc bằng `game:over` `reason: "abandoned"` (đối thủ thắng), phòng đang chờ bị hủy, bị loại khỏi hàng chờ. Kết nối lại bị từ chối ở bước bắt tay với `connect_error` `ACCOUNT_LOCKED`.
