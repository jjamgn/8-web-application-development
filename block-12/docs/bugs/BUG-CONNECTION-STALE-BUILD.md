# Backend build cũ làm tin mới thiếu connectionId

Phát hiện 04/12/2026 từ ảnh người dùng: sidebar có màu nhưng toàn bộ avatar tin nhắn trung tính, tin cùng người không gom.

Kiểm tra trực tiếp máy: process phục vụ 3002 chạy compiled `dist/api/src/server.js`, khởi động 19:01:57; source bổ sung metadata được sửa lúc 20:56:44 và dist được build 20:58:25. Process cũ không tự load lại file JavaScript trên đĩa. HTTP lịch sử gần nhất thiếu connectionId; frontend đúng thiết kế sẽ không đoán người gửi từ tên và dùng màu trung tính.

Đã build lại API, xác minh đúng process đang giữ port 3002 rồi khởi động lại backend 21:05:05. Giữ nguyên Vite/DB/SeaweedFS, không xóa hoặc gửi tin thử vào DB thật. Health 200 và WS connection:ready trên server mới đã kiểm tra. Test browser dùng backend mới + A memory fixture kiểm chứng màu/nhóm, không coi đó là dữ liệu live.

Các tin đã lưu từ process cũ không có metadata nguồn nên không thể khôi phục connectionId của chúng chính xác. Tin mới từ connection mới nhận metadata. Nếu mở nhiều tab cũ, reload và nhập tên lại trước khi kiểm tra tin mới. Khi chạy API bằng npm start (compiled JS), thay source/build cần restart process; npm run dev có watcher cho phát triển.

Lần trước chỉ hoàn tất code/tests và chưa thay process ứng dụng đang chạy, nên người dùng chưa nhận thay đổi backend. Lượt này đã áp dụng vào process thực tế.
