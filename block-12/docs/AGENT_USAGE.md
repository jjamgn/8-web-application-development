# Sử dụng coding agent — Block 12

| Ngày | Vai trò | Agent thực hiện | Phần sinh/chỉnh sửa | Rà soát và giới hạn |
| --- | --- | --- | --- | --- |
| 04/12/2026 | C theo yêu cầu người dùng | Codex | web/**, README, docs/DEMO.md, handoffs/C.md, evidence/role-c, bug report frontend | Agent đọc contract, chạy TypeScript/Vite, state tests và browser tests theo báo cáo. Không khẳng định thành viên thật đã tự rà soát hoặc kiểm thử độc lập. |

Không thực hiện backend A/B, migration, storage hoặc triển khai public. Tài liệu contract do agent viết trong lượt trước theo quyết định người dùng; không coi đó là source backend đã hoàn thành. Nhóm cần bổ sung tên người thật, phần đã tự đọc/sửa, lệnh/test độc lập và ngày xác nhận trước khi nộp. Chỉ ghi những kiểm tra đã thực hiện, không chép kết quả mock thành live.
