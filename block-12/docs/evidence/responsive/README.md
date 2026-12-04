# Kiểm tra responsive — 04/12/2026

Giao diện tím hiện tại đã có breakpoint cho desktop/tablet/mobile. Kiểm tra thực bằng Chrome/Playwright phát hiện hai lỗi trên màn hình ngang:

- 667×375: timeline chỉ cao 35,875px, khó đọc lịch sử.
- 844×390: document cao 448px thay vì 390px; sidebar/identity tràn và header bị cuộn khỏi màn hình.

Bằng chứng trước sửa: [667×375](before-667x375.png), [844×390](before-844x390.png).

## Sửa

Chỉ chỉnh CSS, giữ giao diện/logic/protocol hiện tại:

- Màn hình thấp <=500px, rộng <=1000px: navigation nằm ngang, header/editor/toolbar gọn hơn để giữ vùng đọc tin.
- Sidebar có vùng cuộn riêng ở desktop thấp; header/composer không bị flex ép mất; timeline tối thiểu 64px.
- Composer có max-height và cuộn riêng khi preview/lỗi/draft dài, không đẩy nút và toàn trang ra ngoài viewport.
- Metadata tên dài có thể xuống dòng; pending text, preview và footer co/đổi dòng trong vùng chứa.

## Kết quả thực chạy

Windows/Chrome qua Playwright 1.56.1; Node 26.13.0. HTTP/WS fixtures chỉ phục vụ kiểm thử UI; không kết luận về DB/storage.

| Viewport | Kết quả |
| --- | --- |
| 320×568 | PASS |
| 360×640 | PASS |
| 390×844 | PASS |
| 667×375, ngang | PASS sau sửa |
| 844×390, ngang | PASS sau sửa |
| 768×1024, tablet | PASS |
| 1024×768 | PASS |
| 1440×900 | PASS |

Mỗi kích thước kiểm: welcome không tràn ngang; vào chat với tên dài, URL không có điểm ngắt và ảnh dọc lớn; không tràn toàn trang; nút gửi nằm trong viewport, timeline đủ chiều cao; đổi phòng và gửi tin thành công.

Ca riêng ở 360×480 kiểm preview ảnh, server send error, nút sửa nội dung/gỡ ảnh và xoay sang 844×390 rồi trở lại: draft còn nguyên, composer thao tác được, không tràn trang.

- Full frontend browser regression: **22/22 PASS**, gồm 13 ca cũ + 9 ca responsive.
- State tests: **7/7 PASS**.
- TypeScript + production build: **PASS**.
- Report: [results.json](results.json).
- Đã xem ảnh welcome 320, chat 320 và ngang 844 trực tiếp; xem [welcome](welcome-320.png), [mobile](chat-320x568.png), [landscape](chat-844x390.png).

Chạy lại tại web/: `$env:PLAYWRIGHT_PORT='5184'; npm run test:e2e -- responsive.spec.ts`. Cổng test riêng tránh đụng app 5174 đang chạy. Full regression bỏ bộ lọc tên file.

Đây là viewport simulation trên desktop Chrome, chưa thay kiểm thử điện thoại thật/Safari hoặc bàn phím ảo thực. Không sửa backend, DB, storage hay dữ liệu người dùng.
