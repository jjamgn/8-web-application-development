# Sử dụng coding agent — Block 12

| Ngày | Vai trò | Agent thực hiện | Phần sinh/chỉnh sửa | Rà soát và giới hạn |
| --- | --- | --- | --- | --- |
| 04/12/2026 | C theo yêu cầu người dùng | Codex | web/**, README, docs/DEMO.md, handoffs/C.md, evidence/role-c, bug report frontend | Agent đọc contract, chạy TypeScript/Vite, state tests và browser tests theo báo cáo. Không khẳng định thành viên thật đã tự rà soát hoặc kiểm thử độc lập. |
| 04/12/2026 | B theo yêu cầu người dùng | Codex | contracts/**, api/**, handoff B, kiểm thử backend và BUG-002 | Đã chạy build và kiểm thử HTTP/WebSocket với service dữ liệu giả lập. Tích hợp DB và kho ảnh còn chờ Role A. |
| 04/12/2026 | A theo yêu cầu người dùng | Codex | Prisma, repositories/services/images/storage, infra SeaweedFS, test/handoff/evidence A, BUG-004–006 | Kiểm chứng PostgreSQL/SeaweedFS native riêng, 27 test A và restart; xem evidence A. Chưa xác nhận thành viên thật kiểm độc lập. |
| 04/12/2026 | Hợp nhất và push main theo yêu cầu người dùng | Codex | Giữ B/C từ origin/main, runtime A→B, registry lỗi/DTO chung, scripts/lockfile/test runner và hướng dẫn chạy | Kết quả kiểm tra bản ghép ghi tại evidence/integration.md. Không dùng báo cáo mock để khẳng định production/LAN đã nghiệm thu. |

Tài liệu contract do agent viết trong lượt trước theo quyết định của người dùng. Nhóm cần bổ sung tên người thật, phần đã tự đọc/sửa, lệnh/test độc lập và ngày xác nhận trước khi nộp. Kết quả kiểm thử ghi theo môi trường thực tế đã chạy.
