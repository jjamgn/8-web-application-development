# Bàn giao C — React và kiểm chứng trình duyệt

Ngày 04/12/2026. Source trong working copy chưa commit, không có commit A/B tích hợp. Không sửa source hoặc dữ liệu block trước, không tạo backend thay A/B.

## Phần đã triển khai

- React/Vite/TypeScript, Quill 2.0.3; giao diện desktop/mobile, label/keyboard/IME, Ctrl/Cmd+Enter, rich content renderer và preview ảnh.
- Nhập tên/deep link hai phòng, draft/ảnh/attempt riêng từng phòng trong memory; reload mất draft đúng contract.
- HTTP và WS same origin qua proxy 3002, join trước history, requestId correlation, ack/event dedup, BigInt ordering, cursor không vượt gap, phân trang catch-up đến fixed watermark, lịch sử cũ và phục hồi khi reconnect.
- Một socket/app, backoff jitter, cleanup listener/timer/request khi đổi phòng/thoát, đối soát mỗi 15 giây/tab visible; error/retry rõ ràng.
- Upload JPEG/PNG frontend check, server error giữ draft/ảnh cũ, object URL revoke; trạng thái sending/uncertain/error; retry đóng băng payload/UUID, chờ ack có server ID.
- Tests state/Playwright controlled fixtures; live smoke opt-in không intercept; hướng dẫn và bug report thật BUG-001.

## Chạy và kiểm tra

Trong `web/`: `npm ci`, `npm run dev` (5174), `npm run build`, `npm test`, `npm run test:e2e`. Chrome local là channel mặc định. Báo cáo kết quả/screenshot: [verification](../evidence/role-c/verification.md).

## Điểm ghép cho B

1. `src/protocol.ts` tạm khai báo đúng wire DTO từ contract vì chưa có contracts/ của B. B cung cấp shared DTO thì thay import tại boundary này, không thay tên field/envelope để chiều UI. Frontend không có Prisma/S3 import.
2. Cần `/api/rooms`, `/api/rooms/:roomId/messages`, POST `/api/images`, GET/HEAD media và Upgrade `/ws`. Response history luôn items tăng seq và highWaterSeq/hasMore/nextCursor như contract. seq là string decimal.
3. `connection:ready` và `message:new` dùng top-level data; ack dùng requestId/data; error dùng requestId/error. Gửi ack join trước sync và ack message chỉ sau commit. Retry giữ clientMessageId nhưng requestId mới.
4. Backend Origin phải đúng localhost:5174 hoặc LAN; `vite.config.ts` giữ Origin và proxy WS=true. Production mount web/dist cùng origin và SPA fallback không nuốt /api /media /ws.
5. Cần kiểm chứng module boundary shared contracts, production Express deep link và real WS Upgrade khi B sẵn sàng. Frontend hiện tự build được, chưa chứng minh tích hợp contracts/ chưa tồn tại.

## Điểm ghép cho A

1. Upload nhận file field image; trả `{ok:true,data:{image:ImageDto,expiresAt}}`. Client preview bằng object URL local, không fetch URL UNATTACHED.
2. imageId/null đi trong message:send; `MessageDto.image` canonical do server trả. Không gửi tên file/storageKey/bytes ảnh qua WS.
3. Lịch sử recent 50, older beforeSeq, afterSeq/throughSeq để catch-up >50. Không có API auth/room management.

## Những việc còn chờ tại thời điểm bàn giao C ban đầu

**Cập nhật ghép 04/12/2026:** A/B đã có source và runtime nối vào server. Trạng thái DB/storage/production HTTP/WS hiện hành nằm trong [báo cáo tích hợp](../evidence/integration.md). Các giới hạn dưới đây ghi snapshot C trước tích hợp; vẫn chưa thay xác nhận browser/LAN/video của người thật.

- Toàn bộ test DB/SeaweedFS/transaction/sanitize server/decoder/cleanup/restart thuộc A/B và nghiệm thu live; chưa có source A/B hoặc cấu hình môi trường Block 12.
- Live smoke đã cung cấp, chưa thực thi với backend thật; chạy mặc định skip có lý do. Không tạo secret/DB/bucket hoặc dùng DB block cũ.
- Video Network live, SQL/S3/hash đối chiếu, LAN và kiểm thử thủ công độc lập của nhóm chưa có. Quy trình ở [DEMO](../DEMO.md).
- Các test mock kiểm tra contract/hành vi client; ba tab trong mock không chứng minh server B không leak phòng. Browser safety renderer không thay sanitizer server.
- Nhóm điền tên thật, SHA source nền khi commit và phần tự đọc/sửa trong AGENT_USAGE. Dependency/lockfile frontend đã khóa, backend do B quyết định theo contract.
