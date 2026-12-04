# Kết quả kiểm thử Role B — 04/12/2026

Codex chạy trên Windows x64, Node `26.12.1`, npm `11.20.0`, nhánh `codex/block12-b`, nền `80303d7` cùng các file Role B chưa commit. HTTP và WebSocket dùng server loopback thật, Supertest và `ws`; lớp DB/storage là fixture trong bộ test.

| Kiểm tra | Kết quả | Bằng chứng |
| --- | --- | --- |
| `npm ci` | PASS | Cài lại 183 gói từ lockfile trên Windows; bước cài của Prisma cần truy cập thư mục tạm của hệ thống. |
| `npm run build` | PASS | TypeScript biên dịch backend và shared contracts. |
| `npm test` | PASS | 23 qua, 0 lỗi, 0 bỏ qua. Các file test tự động trong `api/tests/`. |
| Bundle `contracts/index.ts` với esbuild `platform: browser`, ESM | PASS | Bundle chạy được phép chuẩn hóa tên và đọc hai room ID `chung,web`. Chưa ghép Vite của C. |
| Entrypoint production và runner live với cấu hình mẫu | Kiểm tra điểm ghép PASS; live NOT TESTED | Hai đường vào đều báo thiếu `api/src/services/runtime.ts` trước khi kết nối DB/kho. |

## Đối chiếu với ma trận nghiệm thu

| Mã | Đã kiểm tra ở ranh giới của B | Phần nghiệm thu đang chờ |
| --- | --- | --- |
| E02, E03 | Ba WS client, hai phòng; từ chối gửi sai phòng/sai tên/chưa join; join sai giữ phòng cũ; leave idempotent. | Ba tab browser và đối chiếu SQL. |
| E04, E05, E06 | Giả lập lỗi ghi, retry đồng thời, mất ack ở socket cũ, replay sau reconnect và conflict. Không phát lại replay. | DB thật, retry với ảnh và trạng thái UI. |
| E07–E10 | Thứ tự xử lý WS, đổi phòng sáu lần, event đến lệch seq, HTTP trả theo seq, catch-up `50 + 50 + 20` với watermark cố định khi có tin mới. | DB thật, reducer và response history cũ trong browser. |
| E11–E13 | HTML canonical, định dạng/link, key dư, text rỗng/ảnh, byte limit HTML trước và sau lọc, frame phân mảnh đúng/ngay trên 16 KiB. | Đối chiếu HTML qua DB, UI và restart. |
| E18, E21 | Role B truyền một imageId đã kiểm tra và mount GET/HEAD; test kiểm HTTP/cache/lỗi từ handler fixture. | Tranh chấp claim ảnh, verify bytes/hash và storage thật. |
| E22 | Sau commit fixture, ép lỗi dispatch và xác nhận phòng bị đóng `1011`; tải lại được tin qua HTTP, retry không sinh thêm event. | Đối soát trên browser với DB thật. |
| E23 | WS Origin/path, binary/oversize, timeout join, thiếu pong, rate-limit, queue, backpressure, connection thứ 201. Upload Origin, rate/IP, hàng đợi và slot. | Kiểm giới hạn trên môi trường chạy demo. |
| E25 | Cài/build/test, HTTP deep link với static fixture, API/Media/WS fallback trả mã lỗi. | Build Vite thật, localhost/LAN, runtime A. |
| E26 | Handoff B và báo cáo lỗi NUL đã sửa. | Video Network, rà soát độc lập của nhóm và evidence chung. |

Kết quả tích hợp PostgreSQL, SeaweedFS, browser, LAN và video ở trạng thái **NOT TESTED**. [Handoff và cách chạy](../handoffs/B.md) · [BUG-002](../bugs/BUG-002.md)
