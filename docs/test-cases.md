# Bộ test case thủ công

Các trường hợp không tự động hóa được bằng Vitest hoặc bot load test (cần trình duyệt, mạng, nhiều thiết bị). Test tự động (luật cờ, đồng hồ, Elo, hàng chờ, chat, phân tích) chạy bằng `cd server && npm test`.

**Chuẩn bị:** server và client đang chạy, có ít nhất 3 tài khoản người chơi (A, B, C) và 1 tài khoản admin; dùng hai trình duyệt hoặc một cửa sổ ẩn danh cho hai người chơi. Cột *Kết quả thực tế* và *Đạt/Không đạt* điền khi kiểm thử.


## Kết nối và phiên làm việc

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Đạt/Không đạt |
|---|---|---|---|---|---|
| TC01 | Tải lại trang (F5) giữa ván | 1. Hai người chơi vào ván 5+0, đi vài nước.<br>2. Người A nhấn F5. | Trang tải lại, A vào lại đúng ván: bàn cờ, lịch sử nước đi, đồng hồ khớp với người B. Không phải tạo ván mới. B thấy A offline rồi online lại trong vài giây. | | |
| TC02 | F5 khi đến lượt mình và đồng hồ đang chạy | 1. Đến lượt A, chờ 10 giây.<br>2. A nhấn F5. | Đồng hồ của A sau khi tải lại đã trừ cả thời gian lúc tải trang (lấy theo giờ server, không quay lại giá trị cũ). | | |
| TC03 | Đóng tab rồi mở lại trong thời gian chờ | 1. Đang trong ván, A đóng tab.<br>2. Trong vòng 60 giây A mở lại trang web, đăng nhập (nếu cần). | A tự được đưa lại vào ván đang chơi. B thấy thông báo đối thủ mất kết nối, sau đó thấy đối thủ trở lại. Ván tiếp tục bình thường. | | |
| TC04 | Đóng tab và không quay lại | 1. Đang trong ván, A đóng tab và không mở lại.<br>2. B chờ hơn 60 giây. | B thấy bộ đếm chờ đối thủ. Hết thời gian chờ, ván kết thúc: B thắng (lý do bỏ ván), Elo cập nhật đúng một lần nếu ván tính điểm. | | |
| TC05 | Rớt mạng rồi có lại | 1. Đang trong ván, A tắt Wi-Fi (hoặc bật Offline trong DevTools > Network) khoảng 10 giây.<br>2. Bật mạng lại. | Client hiện trạng thái mất kết nối, tự kết nối lại và đồng bộ bàn cờ, đồng hồ. Nước B đã đi trong lúc A offline hiển thị đúng. | | |
| TC06 | Rớt mạng quá lâu | 1. A tắt mạng hơn 60 giây khi đang trong ván.<br>2. Bật mạng lại. | Ván đã kết thúc theo luật bỏ ván. A thấy kết quả thua và không thể đi tiếp. | | |
| TC07 | Hai tab cùng một tài khoản | 1. Đăng nhập tài khoản A ở tab 1 và tab 2.<br>2. Vào ván ở tab 1, đi một nước.<br>3. Quan sát tab 2, thử đi nước ở tab 2. | Cả hai tab đồng bộ thế cờ. Nước đi chỉ được chấp nhận đúng lượt, không bị đi hai lần. Không tạo thêm ván thứ hai khi đang có ván (báo đang có ván). | | |
| TC08 | Hai tab: tab thứ hai tạo phòng khi đang có ván | 1. A đang trong ván ở tab 1.<br>2. Ở tab 2 A bấm tạo phòng hoặc ghép nhanh. | Bị từ chối với thông báo đang có ván khác. Ván ở tab 1 không bị ảnh hưởng. | | |
| TC09 | Đóng một trong hai tab khi chơi | 1. A mở hai tab cùng vào ván.<br>2. Đóng tab 1. | A vẫn còn tab 2 nên không bị tính offline; ván không bị xử bỏ. | | |
| TC10 | Đăng xuất khi đang trong ván | 1. A đang trong ván.<br>2. A bấm Đăng xuất. | Kết nối socket đóng. Đối phương thấy A offline. Nếu A đăng nhập lại kịp thời gian chờ thì vào lại ván. | | |

## Ghép nhanh và phòng

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Đạt/Không đạt |
|---|---|---|---|---|---|
| TC11 | Hủy ghép nhanh | 1. A chọn 5+0 và bấm Ghép nhanh.<br>2. Khi đang chờ, bấm Hủy. | A rời hàng chờ, giao diện quay về màn chọn. Sau đó B vào ghép nhanh 5+0 thì không bị ghép với A (B phải chờ). | | |
| TC12 | Hủy ghép nhanh đúng lúc đối thủ vào | 1. A ghép nhanh, B vào ghép nhanh gần như cùng lúc A bấm Hủy. | Chỉ xảy ra một trong hai: A bị hủy thành công và B tiếp tục chờ, hoặc đã ghép và cả hai vào ván. Không có ván treo, không có người ở trạng thái vừa chờ vừa có ván. | | |
| TC13 | Đóng tab khi đang chờ ghép nhanh | 1. A bấm Ghép nhanh rồi đóng tab.<br>2. B vào ghép nhanh cùng bộ thời gian. | A bị đưa ra khỏi hàng chờ khi mất kết nối; B không bị ghép với A. | | |
| TC14 | Ghép nhanh hai tab cùng tài khoản | 1. A bấm Ghép nhanh ở tab 1.<br>2. A bấm Ghép nhanh ở tab 2. | Tab 2 báo đang trong hàng chờ; không vào hàng chờ hai lần. | | |
| TC15 | Hủy phòng chờ | 1. A tạo phòng, nhận mã.<br>2. A bấm Hủy phòng.<br>3. B nhập mã phòng đó. | B nhận lỗi không tìm thấy phòng. A có thể tạo phòng mới ngay. | | |
| TC16 | Phòng chờ khi chủ phòng mất kết nối | 1. A tạo phòng rồi đóng tab, không mở lại.<br>2. Chờ hơn 30 giây rồi B nhập mã phòng. | Phòng đã bị hủy, B nhận lỗi không tìm thấy phòng. | | |

## Phân quyền và xác thực

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Đạt/Không đạt |
|---|---|---|---|---|---|
| TC17 | Người chơi gọi API quản trị | 1. Đăng nhập bằng tài khoản người chơi, lấy token.<br>2. Gọi GET /api/admin/users và GET /api/admin/stats với token đó (Postman hoặc curl). | Trả về 403 FORBIDDEN. Không lộ dữ liệu. Trong giao diện, người chơi vào đường dẫn /admin bị chuyển hướng hoặc báo không có quyền. | | |
| TC18 | Người chơi khóa tài khoản người khác | 1. Dùng token người chơi gọi POST /api/admin/users/<id>/lock. | Trả về 403 FORBIDDEN, tài khoản mục tiêu vẫn hoạt động. | | |
| TC19 | Gọi API quản trị không có token | 1. Gọi GET /api/admin/users không kèm header Authorization. | Trả về 401 UNAUTHORIZED. | | |
| TC20 | Đi nước thay người khác | 1. A và B đang chơi ván X. Người chơi C đăng nhập.<br>2. Dùng socket (hoặc console trình duyệt) của C gửi game:move với gameId của ván X. | C nhận lỗi không thuộc ván này (NOT_YOUR_GAME). Thế cờ của ván X không đổi, và C không nhận được game:move_rejected chứa thế cờ. | | |
| TC21 | Đi nước khi chưa đến lượt | 1. A là Trắng, đến lượt A. B gửi game:move qua socket. | B nhận lỗi chưa đến lượt (NOT_YOUR_TURN), bàn cờ không đổi, đồng hồ không đổi. | | |
| TC22 | Xin thua, cầu hòa thay người khác | 1. C (không thuộc ván X) gửi game:resign, game:offer_draw với gameId của X. | Cả hai đều bị từ chối (NOT_YOUR_GAME). Ván X không kết thúc. | | |
| TC23 | Chat vào ván của người khác | 1. C gửi chat:send với gameId của ván X. | Bị từ chối NOT_YOUR_GAME. A và B không nhận được tin. | | |
| TC24 | Xem phân tích ván của người khác | 1. Người chơi C gọi GET /api/games/<id ván X đã kết thúc>/analysis. | Trả về 403 FORBIDDEN (chỉ hai người chơi và admin được xem). Không lộ dữ liệu phân tích. | | |
| TC25 | Token hết hạn | 1. Đăng nhập, sửa localStorage thay token bằng token đã hết hạn (hoặc đặt JWT_EXPIRES_IN=10s ở server và chờ).<br>2. Tải lại trang hoặc gọi API bất kỳ cần đăng nhập. | API trả 401 INVALID_TOKEN; client xóa phiên và chuyển về trang đăng nhập. Kết nối socket bị từ chối. | | |
| TC26 | Token sai/bị sửa | 1. Đổi một ký tự trong token ở localStorage.<br>2. Tải lại trang. | Giống test token hết hạn: 401, về trang đăng nhập; không có lỗi trắng trang. | | |
| TC27 | Kết nối socket không có token | 1. Dùng script socket.io-client kết nối không truyền auth.token. | Kết nối bị từ chối (connect_error: UNAUTHORIZED). | | |
| TC28 | Đăng nhập tài khoản bị khóa | 1. Admin khóa tài khoản A.<br>2. A đăng nhập. | Thông báo tài khoản đã bị khóa (ACCOUNT_LOCKED), không vào được hệ thống. | | |
| TC29 | Khóa tài khoản khi đang đăng nhập | 1. A đang đăng nhập, mở trang bất kỳ.<br>2. Admin khóa A.<br>3. A thực hiện thao tác cần xác thực (tải lại trang, gọi API). | Yêu cầu tiếp theo của A bị từ chối ACCOUNT_LOCKED và A bị đưa về trang đăng nhập. Mở khóa thì A đăng nhập lại bình thường. | | |
| TC30 | Khóa tài khoản đang trong ván | 1. A và B đang chơi.<br>2. Admin khóa A. | Ghi nhận hành vi của hệ thống (A bị ngắt hay ván tiếp tục) và ván cuối cùng vẫn kết thúc đúng, không bị treo; B không bị mất ván oan. Ghi rõ kết quả quan sát ở cột thực tế. | | |
| TC31 | Admin không tự khóa mình | 1. Admin gọi POST /api/admin/users/<id của chính mình>/lock. | Trả về 400 CANNOT_TARGET_SELF, admin vẫn hoạt động. | | |
| TC32 | Đăng nhập sai mật khẩu nhiều lần | 1. Nhập sai mật khẩu 11 lần trong 1 phút. | Lần thứ 11 nhận 429 TOO_MANY_REQUESTS; sau 1 phút đăng nhập lại được. | | |

## Luật chơi và kết thúc ván (kiểm tra bằng giao diện)

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Đạt/Không đạt |
|---|---|---|---|---|---|
| TC33 | Xin hòa và đối phương đi nước | 1. A bấm cầu hòa.<br>2. B không trả lời mà đi một nước. | Lời cầu hòa tự hủy, hộp thoại biến mất ở cả hai bên. | | |
| TC34 | Hết giờ | 1. Chơi 3+2, A không đi nước nào cho đến khi hết giờ. | Ván kết thúc ngay khi đồng hồ A về 0: B thắng (hết giờ), hiển thị đúng lý do. | | |
| TC35 | Phong cấp | 1. Đưa tốt đến hàng cuối. | Hiện hộp chọn quân phong cấp (Hậu, Xe, Tượng, Mã), nước đi áp dụng đúng quân đã chọn. | | |

**Ghi chú ghi nhận lỗi:** mỗi trường hợp không đạt ghi lại mã test, bước tái hiện, ảnh chụp màn hình và log server (nếu có).
