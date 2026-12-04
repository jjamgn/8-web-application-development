# Sử dụng coding agent — Block 12

| Ngày | Vai trò | Agent thực hiện | Phần sinh/chỉnh sửa | Rà soát và giới hạn |
| --- | --- | --- | --- | --- |
| 04/12/2026 | C theo yêu cầu người dùng | Codex | web/**, README, docs/DEMO.md, handoffs/C.md, evidence/role-c, bug report frontend | Agent đọc contract, chạy TypeScript/Vite, state tests và browser tests theo báo cáo. Không khẳng định thành viên thật đã tự rà soát hoặc kiểm thử độc lập. |
| 04/12/2026 | B theo yêu cầu người dùng | Codex | contracts/**, api/**, handoff B, kiểm thử backend và BUG-002 | Đã chạy build và kiểm thử HTTP/WebSocket với service dữ liệu giả lập. Tích hợp DB và kho ảnh còn chờ Role A. |
| 04/12/2026 | A theo yêu cầu người dùng | Codex | Prisma, repositories/services/images/storage, infra SeaweedFS, test/handoff/evidence A, BUG-004–006 | Kiểm chứng PostgreSQL/SeaweedFS native riêng, 27 test A và restart; xem evidence A. Chưa xác nhận thành viên thật kiểm độc lập. |
| 04/12/2026 | Hợp nhất và push main theo yêu cầu người dùng | Codex | Giữ B/C từ origin/main, runtime A→B, registry lỗi/DTO chung, scripts/lockfile/test runner và hướng dẫn chạy | Kết quả kiểm tra bản ghép ghi tại evidence/integration.md. Không dùng báo cáo mock để khẳng định production/LAN đã nghiệm thu. |

Tài liệu contract do agent viết trong lượt trước theo quyết định của người dùng. Nhóm cần bổ sung tên người thật, phần đã tự đọc/sửa, lệnh/test độc lập và ngày xác nhận trước khi nộp. Kết quả kiểm thử ghi theo môi trường thực tế đã chạy.

## Ghép B–C — 04/12/2026

Codex theo yêu cầu người dùng: chuyển frontend sang DTO/limits/validation dùng chung B, mở Vite fs allow cho contracts; viết test harness `api/tests/bc-server.ts` và Playwright `chat.bc.spec.ts` qua server B thật với A giả lập. Đã chạy build B/C, 23 backend tests, 5 state tests, 13 frontend tests và 4 integration tests. Không thay runtime A/DB/storage, không tuyên bố live hoặc người thật đã tự rà soát; xem evidence/BC-integration.md.

## Connection UI — 04/12/2026

Codex theo yêu cầu người dùng sửa màu theo connection server, gom nhóm canonical liền nhau và bỏ icon/câu hướng dẫn đã chỉ định. Không sửa DB/Prisma hay credential. Kiểm chứng: API build + 33 unit/integration tests, web build + 7 state tests + 13 browser regression + 5 B–C browser tests đạt. Server ứng dụng đang chạy được giữ nguyên; test dùng các cổng riêng (15174/13002/13003 và 15175). Connection là metadata hiển thị tạm, không phải tài khoản. Raw results: evidence/connection-ui-results.json và evidence/connection-ui-frontend-results.json.
