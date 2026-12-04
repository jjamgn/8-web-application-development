# Kiểm chứng phần C — 04/12/2026

## Phạm vi và môi trường

Windows, Node **26.13.0**, npm **11.20.0**, Chrome local qua Playwright **1.56.1**. Working copy chưa commit; không gán kết quả cho SHA chưa chứa file này. Chỉ frontend có source, A/B chưa có. Agent thực hiện test; chưa có xác nhận kiểm thử thủ công độc lập của nhóm.

## Kết quả

| Kiểm tra | Kết quả | Ý nghĩa |
| --- | --- | --- |
| `npm run build` | PASS | TypeScript và Vite production build; không có backend giả trong bundle. |
| `npm test` | PASS, 5 tests | Gap/cursor, idempotent merge, BigInt > MAX_SAFE_INTEGER, lịch sử cũ, xung đột và UTF-8/name. |
| `npm run test:e2e` | PASS, 13/13 tests (17,0 giây) | Browser Chrome, controlled HTTP/WS; các ca mô tả dưới. |
| `npm run test:e2e:live` không bật BLOCK12_LIVE | 1 SKIPPED | Chưa có backend A/B/DB/storage; không tính là PASS live. |
| Xem screenshot desktop/mobile | Đã xem ảnh thật | Bố cục 1440×1000 và 390×844, không tràn ngang ở viewport kiểm tra. |
| SQL/S3/hash, restart, LAN/HTTPS | NOT TESTED | Phải ghép và kiểm bằng môi trường thật. |

Browser cases: name validation/deep link/mobile; send ack/event dedup và phím tắt; draft riêng khi đổi phòng nhiều lần; upload error và send error không mất draft; mất ack đợi 10 giây rồi retry payload/UUID cũ; reconnect 120 tin thiếu qua các query `afterSeq=1`, `afterSeq=51&throughSeq=121`, `afterSeq=101&throughSeq=121`; older history và client render malicious markup; hồi quy Back; toolbar Quill bold/italic/ordered/bullet/link; snapshots; ba tab trong mock; gap repair và đối soát tin commit không có event.

Raw summary/report: [browser-results.json](browser-results.json) (copy từ kết quả lần chạy cuối, không chứa secret). Full HTML/trace tái tạo bằng npm run test:e2e trong thư mục gitignored web/playwright-report và web/test-results.

Ảnh controlled fixture: [desktop](desktop.png), [mobile](mobile.png). Tin/names trong ảnh là fixture, không phải dữ liệu DB thật. [BUG-001](../../bugs/BUG-001.md) ghi lỗi Back phát hiện và sửa, có fail-before và regression-pass.

## Liên hệ checklist contract

- E06/E08/E09/E10/E11/E17/E24: có kiểm chứng client bằng state tests/controlled browser theo các case thực chạy; chưa ký PASS toàn bộ tiêu chí liên quan server/live.
- E02: ba tab được kiểm với mock hub; room routing server thật chưa kiểm.
- E12: renderer client không thực thi script/href độc hại trong fixture; sanitizer trước lưu DB/broadcast là NOT TESTED.
- E22: đối soát client phục hồi fixture commit thiếu event; commit/broadcast fault thật là NOT TESTED.
- E25: frontend build/tests đạt; production Express/deep link thật, LAN và backend build chưa kiểm.
- E26: README/contract/handoff/agent usage/bug report đã có; video live, SQL/storage và kiểm chứng độc lập còn thiếu.

Không chuyển trạng thái toàn bộ E01–E26 sang đạt dựa vào báo cáo này. C tổng hợp kết quả A/B sau khi họ cung cấp bằng chứng, không tự suy đoán PASS.
