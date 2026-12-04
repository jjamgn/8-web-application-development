# Demo và nghiệm thu Block 12

## Trạng thái

Đã ghép runtime A, HTTP/WebSocket B và frontend C. Demo cần PostgreSQL và SeaweedFS riêng cho Block 12 theo README. Kết quả tự động được ghi trong [báo cáo tích hợp](evidence/integration.md); video live và kiểm thử thủ công của nhóm vẫn cần thực hiện, không thay bằng output test.

## Chuẩn bị khi A/B sẵn sàng

1. Dùng PostgreSQL/SeaweedFS riêng của Block 12, migration và seed hai phòng, không reset dữ liệu thật của block trước. A cung cấp lệnh setup, B cung cấp server/origin.
2. Khởi động A/B tại 127.0.0.1:3002, web tại localhost:5174; APP_ORIGIN khớp. Chạy build/test backend và frontend, ghi phiên bản/commit thật.
3. Mở ba tab Chrome: An/Bình ở Chung, Chi ở Web; DevTools Network có Fetch/XHR và WS, Preserve log. Tên có thể trùng và không xác thực.

## Quay video và đối chiếu

1. Gửi đậm/nghiêng/danh sách/link; upload một JPEG/PNG, gửi ảnh-only rồi text+ảnh. Chỉ các tab cùng phòng nhận event; kiểm frame của tab Web chứ không chỉ nhìn UI.
2. Đối chiếu message.id/clientMessageId/seq/imageId với SQL, object WebP và hash/kích thước. Không quay credential hoặc chuỗi kết nối.
3. Đổi phòng nhiều lần, draft mỗi phòng được giữ; upload lỗi vẫn còn text; reload cần nhập tên lại và đọc được tin đã lưu.
4. Ngắt connection một tab (DevTools hoặc tắt máy chủ), tab khác gửi thêm tin; reconnect tự join rồi GET afterSeq. Chứng minh không mất/trùng. Kiểm thêm >=120 tin với tốc độ đúng limiter để chứng minh qua ba trang.
5. Dùng fault harness test riêng của B: commit nhưng mất ack; UI Chưa xác nhận, retry UUID/payload cũ và DB vẫn một row. Không thêm fault endpoint công khai vào app thật.
6. Gửi trực tiếp WS XSS/room giả và upload file giả bằng công cụ test. SQL/event không chứa nội dung nguy hiểm, file không được công bố.
7. Restart backend và SeaweedFS giữ volume/path; mở lại lịch sử/ảnh không seed hoặc upload lại. Kiểm HTTP/media/hash và SQL trước/sau.
8. Trình bày bug report thực tế, kết quả retest và giới hạn. Bug frontend tìm bằng mock không phải bằng chứng lỗi DB/server.

Lưu video, timestamp, output lệnh, SQL đã lọc, S3 listing/hash và ma trận PASS/FAIL/NOT TESTED trong docs/evidence. Mỗi thành viên tự kiểm chứng phần mình; C chỉ tổng hợp báo cáo đã được A/B cung cấp. Ít nhất một người trong nhóm thực hiện kiểm thử thủ công độc lập trước khi nộp.
