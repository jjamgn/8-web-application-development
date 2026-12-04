# Lọc nội dung chat

Server kiểm tra phần chữ sau khi lọc HTML, trước `saveMessage`. Tin vi phạm trả lỗi WebSocket `CONTENT_BLOCKED` (không retry), không lưu, không tăng số thứ tự và không phát cho phòng. Ảnh đính kèm không bỏ qua bước kiểm tra chữ.

Frontend hiển thị thông báo lỗi của server trong khung soạn. Bản nháp và ảnh đang soạn được giữ; bấm **Sửa nội dung**, sửa lời nhắn rồi gửi lại. Cả client tự viết hoặc gửi trực tiếp qua WebSocket đều phải qua cùng bộ lọc.

Danh sách chính sách nằm ở `api/src/content/moderation.ts`: các cụm thô tục Việt/Anh, viết tắt thông dụng và lời đe dọa bạo lực. Chữ được chuẩn hóa Unicode, hoa/thường, dấu tiếng Việt, ký tự vô hình, một số số thay chữ và dấu phân cách. HTML entity được giải mã; định dạng inline không chia cắt từ để lách bộ lọc. Chỉ kiểm tra chữ hiển thị, không kiểm tra URL của liên kết.

Tránh thêm các từ không dấu dễ gây chặn nhầm như `lon` (lớn), `buoi` (bưởi), `du` (du lịch), `cac` (các). Có bộ kiểm tra riêng cho một số từ thô tục có dấu. Theo chính sách của nhóm, từ “giết” bị chặn độc lập với ngữ cảnh, gồm dạng không dấu và chèn dấu phân cách; cả “con mèo này đã giết hết mấy con cá” hoặc “giết process bị treo” đều bị chặn. Câu “phòng chống bạo lực học đường” vẫn được phép. Chỉ khớp từ đầy đủ, không khớp chuỗi con nằm trong từ dài hơn.

Đây là bộ lọc theo danh sách, không phân tích ngữ cảnh: có thể chặn cả trích dẫn và bỏ sót tiếng lóng, lỗi chính tả hay cách né mới. Không kiểm duyệt chữ trong ảnh, tên hiển thị hoặc tin đã lưu trước khi bật bộ lọc. Không gửi nội dung tới dịch vụ bên ngoài.

Từ “máu” cũng bị chặn ở mọi ngữ cảnh, kể cả “hiến máu”, dạng không dấu `mau` và dạng chèn dấu phân cách. Vì bỏ dấu tiếng Việt, quy tắc này cũng khớp “màu”, “mẫu” hoặc “mau”; đây là giới hạn của chính sách khớp từ hiện tại.

Kiểm chứng: `api/tests/content.test.ts` kiểm tra biến thể, Unicode, HTML và trường hợp không chặn; `api/tests/realtime.test.ts` kiểm tra raw WS bị từ chối trước khi lưu/phát và gửi lại nội dung hợp lệ thành công. Chạy `npm test` trong `api`; bộ test dùng dữ liệu bộ nhớ/fixture riêng, không dùng DB chung.

Sau khi cập nhật code, khởi động lại API để nạp chính sách mới; không cần migration hay thay `.env`.
