# Ghép B–C — 04/12/2026

## Phần đã nối

- C import/re-export DTO của B từ contracts/index.ts, không giữ định nghĩa DTO trùng. Vite chỉ cho phép truy cập web/ và contracts/; TypeScript kiểm cả module dùng chung. Module contracts chỉ có type/validation/constants/errors, không kéo Prisma/S3 hoặc code server vào browser.
- Dùng chung LIMITS cho nội dung/frame/ảnh, normalizeDisplayName, hasVisibleText và isSeq. Tên chỉ chứa Unicode vô hình không được client chấp nhận rồi lại bị B từ chối. seq kiểm cùng miền BigInt PostgreSQL.
- Kiểm HTTP envelope, ready/join/ack/message:new, relative media URL, multipart field image và expiry bằng browser qua B thật. Không đổi tên route/event hoặc interface Role A.
- Vite proxy /api /media /ws giữ Origin. Express B phục vụ web/dist và deep link hai phòng; /api 404 vẫn JSON, không bị SPA fallback nuốt.

## Kiểm chứng thực chạy

Windows/Node 26.13.0/npm 11.20.0, Chrome local; working copy dựa code B commit 03de39d và code C e0652cd, chưa commit phần ghép.

| Lệnh | Kết quả |
| --- | --- |
| api: npm ci và npm run build | Đạt |
| api: npm test | 23/23 đạt |
| web: npm test | 5/5 đạt |
| web: npm run build | Đạt, shared contracts compile/bundle được |
| web: npm run test:e2e | 13/13 đạt, controlled frontend regression |
| web: npm run test:e2e:bc | 4/4 đạt, browser + HTTP/WS B thật |

Các ca B–C không route/intercept browser traffic:

1. Ba tab qua Vite 5174 → B 3002: cùng phòng nhận đúng một tin, phòng khác không nhận frame nội dung; reload vẫn lấy lịch sử từ service test.
2. Browser tạo frame WS trực tiếp chứa script/img-onerror/javascript URL. Sanitizer **thật của B** loại phần nguy hiểm trước khi service test lưu và C hiển thị; HTTP history trả HTML canonical.
3. Browser gửi multipart thật qua Origin/gate của B, preview local, image-only send qua WS, URL UNATTACHED trả 404, attached trả WebP 2×2 qua media route thật của B.
4. Express B tại 3003 phục vụ bundle build, deep link /rooms/web, WS same origin và API JSON 404.

Raw result: [bc-results.json](bc-results.json). Regression frontend sau ghép: [bc-frontend-results.json](bc-frontend-results.json).

## Cách chạy lại

Trong api/: `npm ci`. Trong web/: `npm ci`, `npm run test:e2e:bc`. Script build frontend rồi Playwright tự mở và dừng các process test tại 3002, 5174, 3003. Ba cổng phải trống; không dùng reuseExistingServer để tránh chạy nhầm service.

`api/tests/bc-server.ts` khởi động createChatServer **thật của B** với memoryServices và handler ảnh test. Đây là test harness, không phải entrypoint cho ứng dụng. Không thêm fallback vào src/server.ts, không tạo api/src/services/runtime.ts giả và không cần .env/credential A. npm run dev/npm start của API vẫn yêu cầu runtime A đúng như thiết kế.

## Giới hạn và phần chờ A

- Tin và ảnh fixture ở memory process, mất khi dừng harness; ảnh trả về do Sharp tạo cố định 2×2. Handler upload test chỉ kiểm multipart để kiểm đường nối, **không kiểm decoder/chống file giả/EXIF**, không dùng SeaweedFS. Không đánh dấu các yêu cầu dữ liệu bền vững hoặc transaction thật đạt.
- Bộ integration không chứng minh unique/locking DB, claim ảnh đồng thời, cleanup, TTL, hash kho, restart giữ dữ liệu hoặc pipeline file của A.
- Hồi quy backend B vẫn dùng service test theo báo cáo B; không thay nghiệm thu live A+B+C. LAN/HTTPS, video và kiểm thử thủ công độc lập chưa thực hiện.
- Khi A xong: export createRoleARuntime(config) tại api/src/services/runtime.ts theo api/src/role-a.ts; migrate/seed DB và cấu hình storage; chạy live suite và ma trận contract. Không cần đổi frontend protocol để ghép A.
