# Bàn giao C — React và kiểm chứng trình duyệt

Cập nhật 04/12/2026: C từ commit e0652cd, B từ commit 03de39d. Đã ghép B–C trong working copy (chưa commit phần ghép); còn chờ runtime A. Không sửa source/dữ liệu block trước hoặc tạo runtime A giả cho production.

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

1. Đã ghép `src/protocol.ts` với DTO/LIMITS/validation của B trong `contracts/`. Frontend không có Prisma/S3 import. Xem docs/evidence/BC-integration.md.
2. Cần `/api/rooms`, `/api/rooms/:roomId/messages`, POST `/api/images`, GET/HEAD media và Upgrade `/ws`. Response history luôn items tăng seq và highWaterSeq/hasMore/nextCursor như contract. seq là string decimal.
3. `connection:ready` và `message:new` dùng top-level data; ack dùng requestId/data; error dùng requestId/error. Gửi ack join trước sync và ack message chỉ sau commit. Retry giữ clientMessageId nhưng requestId mới.
4. Backend Origin phải đúng localhost:5174 hoặc LAN; `vite.config.ts` giữ Origin và proxy WS=true. Production mount web/dist cùng origin và SPA fallback không nuốt /api /media /ws.
5. Shared contracts compile/build, production Express deep link và real WS Upgrade đã được kiểm chứng qua bộ B–C 4/4; tầng A giả lập trong tests, chưa chứng minh DB/storage thật.

## Điểm ghép cho A

1. Upload nhận file field image; trả `{ok:true,data:{image:ImageDto,expiresAt}}`. Client preview bằng object URL local, không fetch URL UNATTACHED.
2. imageId/null đi trong message:send; `MessageDto.image` canonical do server trả. Không gửi tên file/storageKey/bytes ảnh qua WS.
3. Lịch sử recent 50, older beforeSeq, afterSeq/throughSeq để catch-up >50. Không có API auth/room management.

## Những việc còn chờ tại thời điểm bàn giao C ban đầu

**Cập nhật ghép 04/12/2026:** A/B đã có source và runtime nối vào server. Trạng thái DB/storage/production HTTP/WS hiện hành nằm trong [báo cáo tích hợp](../evidence/integration.md). Các giới hạn dưới đây ghi snapshot C trước tích hợp; vẫn chưa thay xác nhận browser/LAN/video của người thật.

- Toàn bộ test DB/SeaweedFS/transaction/sanitize server/decoder/cleanup/restart thuộc A/B và nghiệm thu live; đã có B và đã ghép B–C; còn chờ A cùng cấu hình DB/storage Block 12.
- Live smoke đã cung cấp, chưa thực thi với runtime A/DB/storage thật; chạy mặc định skip có lý do. Không tạo secret/DB/bucket hoặc dùng DB block cũ.
- Video Network live, SQL/S3/hash đối chiếu, LAN và kiểm thử thủ công độc lập của nhóm chưa có. Quy trình ở [DEMO](../DEMO.md).
- Các test mock kiểm tra contract/hành vi client; ba tab trong mock không chứng minh server B không leak phòng. Browser safety renderer không thay sanitizer server.
- Nhóm điền tên thật, SHA source nền khi commit và phần tự đọc/sửa trong AGENT_USAGE. Dependency/lockfile frontend đã khóa, backend do B quyết định theo contract.
