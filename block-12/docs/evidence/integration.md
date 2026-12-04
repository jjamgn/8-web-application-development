# Hợp nhất A/B/C — 04/12/2026

Theo yêu cầu người dùng: kéo GitHub mới nhất và push lên main. Nền remote `03de39d1` đã có C (`e0652cdc`) và B (`03de39d1`). Source A được commit thành `9a373c5`, hợp nhất remote bằng merge `60276da`, rồi nối composition ở thay đổi hiện tại. Các báo cáo bàn giao A/B/C trước đó là snapshot lịch sử; không thay bằng bằng chứng nghiệm thu chưa thực hiện.

## Thay đổi khi ghép

- Giữ cả A/B/C; giải quyết add/add `.gitignore` bằng tập ignore hợp nhất. Đổi bug A thành BUG-004–006 để giữ BUG-001 của C và BUG-002 của B.
- Thêm `api/src/services/runtime.ts` đúng `CreateRoleARuntime` của B: Prisma dùng URL cấu hình, S3 dùng cấu hình/timeout của B, không tự bật worker thứ hai; disconnect idempotent.
- Types/giới hạn và lớp lỗi A dùng contracts chung. Error middleware của B nhận đúng IMAGE_NOT_FOUND/IMAGE_UNAVAILABLE/MESSAGE_ID_CONFLICT và lỗi storage/DB, không biến các domain error A thành INTERNAL_ERROR vì khác class.
- Trỏ scripts db:seed/storage:check/storage:cleanup đúng entrypoint A; thêm dev fixture embedded-postgres và cập nhật lockfile backend. `npm test` chạy test không cần DB; database/live/restart chạy qua harness có guard và DB disposable.
- Runner A dùng dependencies backend đã cài, không phụ thuộc scratch package của snapshot A độc lập. `BLOCK12_AB_LIVE=1` chạy thêm test production HTTP/WS B trong cùng fixture thật.
- README/agent usage/handoff ghi cách chạy bản ghép và phân biệt kết quả mới với báo cáo trước tích hợp.

## Kiểm tra thực chạy

Windows x64; Node **24.22.3**, npm **10.7.0**. Từng package đã chạy `npm ci` theo lockfile. API generate Prisma **6.12.0** trước build; không đổi major/Quill.

| Lệnh/nhóm | Kết quả |
| --- | --- |
| api: npm ci, npm run db:generate, npm run build | PASS |
| api: npm test | **29/29 PASS**; 23 HTTP/WS/content mock-service B và 6 Sharp/staging/semaphore A, không kết nối DB môi trường |
| web: npm ci, npm run build | PASS — TypeScript/Vite 7.3.8 |
| web: npm test | **5/5 PASS** state tests |
| api: npm run test:role-a với native SeaweedFS và BLOCK12_AB_LIVE=1 | **28/28 PASS**: 23 PostgreSQL/Sharp/fault + 3 S3 live + 1 production HTTP/WS + 1 restart |
| Prisma validate/migrate trên DB mới, S3 private/probe | PASS; anonymous 403 |

Output: [backend default](integration-api-test.txt), [DB/storage/production HTTP/WS/restart](integration-live-test.txt). Log chỉ chuẩn hóa whitespace cuối dòng để qua git diff --check; không đưa DSN password/key/secret vào source.

Lệnh live từ `api/`:

```powershell
$env:BLOCK12_A_WEED_EXE = '<absolute path to SeaweedFS 4.55 weed.exe>'
$env:BLOCK12_AB_LIVE = '1'
npm run test:role-a
```

Harness tạo PostgreSQL 17.12 trên loopback 55432, DB `block12_a_test_b435937e1bb749aeb105fc9c0edcb8a2`, bucket mới `block12-test-ddfb4400-21d0-4990-9be1-7a115d576865`, SeaweedFS 4.55 S3 18333. Không dùng DB/bucket/credential các block cũ. Lượt production HTTP/WS đi qua `startProductionServer`, Origin, upload, membership, sanitizer với NUL, saveMessage Prisma, concurrent retry cùng UUID, ack/event, history, media GET/HEAD và SHA-256. Sau đó restart PostgreSQL/SeaweedFS trên cùng path và process fixture mới xác minh message/seq/hash/replay. Runner dừng các process của nó khi kết thúc; data/binary/log riêng giữ trong `.verification/` bị ignore.

Lỗi runner được phát hiện lúc ghép: glob `.test.ts` bắt cả live-restart/live A và làm npm test cố chạy chúng khi chưa có fixture. Đã giới hạn mặc định về các test không cần DB; chạy lại 29/29 đạt. Không bỏ database/live tests: chúng nằm trong test:role-a và đã chạy đủ ở bảng trên.

## Giới hạn

Không chạy lại browser Playwright, LAN, Docker runtime, HTTPS/WSS, video Network hay kiểm thử độc lập của người thật trong lượt này. Kết quả browser mock từ C vẫn là báo cáo riêng, không suy thành live browser PASS. Bản ghép build và backend live đã kiểm chứng; chưa ký nghiệm thu toàn ma trận contract. Không thay nội dung contract hoặc nguồn đề khi hợp nhất.
