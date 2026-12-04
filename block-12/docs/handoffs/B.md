# Bàn giao Role B — Block 12

**Cập nhật sau ghép A ngày 04/12/2026:** runtime `api/src/services/runtime.ts` đã có; package scripts DB/storage trỏ tới entrypoint A và lớp lỗi/DTO đã dùng contracts chung. Hướng dẫn bên dưới là snapshot bàn giao B ban đầu. Xem [README hiện hành](../../README.md) và [kết quả tích hợp](../evidence/integration.md).

Triển khai trên nhánh `codex/block12-b`, từ contract đã duyệt tại `80303d7`. Bài giảng cung cấp yêu cầu; tên endpoint, schema và giới hạn sử dụng [contract nhóm](../../BLOCK12_CONTRACT.md).

## Phần đã triển khai

- `contracts/` chứa DTO, giới hạn, kiểm tra request/cursor và mã lỗi dùng chung cho backend và frontend.
- `api/src/` phục vụ HTTP, ghép handler ảnh, kiểm tra Origin, quản lý pipeline upload, lọc HTML và tính SHA-256 từ payload gốc. WebSocket quản lý phòng theo connection, xử lý tuần tự và chỉ phát kết quả mới sau khi `saveMessage` trả về.
- Express phục vụ `web/dist`, với đường dẫn vào thẳng hai phòng. Khi tắt server, backend dừng nhận kết nối, gửi mã WS `1012`, dừng lịch dọn ảnh và chờ công việc đang chạy trước khi ngắt dịch vụ dữ liệu.
- Test giao thức, runner và cấu hình mẫu nằm trong `api/`. Bài kiểm thử live đi qua cùng đường khởi động production.

## Ghép với Role A

Role A export `createRoleARuntime(config)` từ `api/src/services/runtime.ts` theo type `CreateRoleARuntime` trong [`api/src/role-a.ts`](../../api/src/role-a.ts). Runtime trả `listRooms`, `getHistory`, `saveMessage`, `createImageUploadHandler`, `createImageMediaHandler`, `cleanupImages` và `disconnect`.

- `saveMessage` nhận `PreparedMessage` đã lọc và trả sau commit. Trường `replayed` điều khiển việc phát `message:new`; replay chỉ nhận `ack`. A chịu trách nhiệm giao dịch, uniqueness, khả năng replay qua restart, claim ảnh và ánh xạ DB sang DTO.
- `getHistory` nhận mode và cursor đã kiểm tra định dạng. A đọc snapshot, kiểm tra cursor so với watermark của DB và áp dụng phân trang 50 tin.
- Handler upload nhận multipart chưa qua parser và trả một `Promise` hoàn tất sau khi tác vụ ảnh cùng cleanup theo request đã kết thúc, kể cả lúc client ngắt. B kiểm Origin, limiter và Content-Length khai báo; A đếm bytes khi streaming và sở hữu staging, xử lý ảnh và bù trừ lỗi.
- Handler media dùng `req.params.imageId` ở `GET/HEAD /media/images/:imageId.webp`. A xác minh trạng thái và nội dung object rồi đặt headers thành công. B giữ `no-store` cho lỗi. Cả hai handler có thể ném `DomainError` hoặc chuyển lỗi bằng `next(error)` để trả JSON thống nhất.
- Server gọi `cleanupImages({ dryRun: false })` mỗi 10 phút, mỗi lần một tác vụ. A triển khai logic cleanup, phối hợp với CLI nếu dùng đồng thời và áp dụng `s3.connectTimeoutMs`/`s3.requestTimeoutMs` cho client kho. `disconnect` đóng các tài nguyên A đã tạo.
- Package đã khai báo lệnh cho `prisma/schema.prisma`, `prisma/seed.ts`, `scripts/storage-check.ts` và `scripts/storage-cleanup.ts`. Role A cung cấp các file này, migration và hạ tầng SeaweedFS. Giá trị mẫu nằm tại [`api/.env.example`](../../api/.env.example).

## Ghép với Role C

Từ `web/src/`, có thể import `../../contracts/index.js` bằng TypeScript/Vite. Entrypoint đã bundle được ở chế độ browser ESM. Khi cấu hình Vite, cho phép đọc thư mục cha `block-12/` nếu cần; chuyển tiếp `/api`, `/media`, `/ws` tới cổng 3002 và bật `ws: true` cho `/ws`. Giữ `Origin` của trang khi proxy. `APP_ORIGIN` phải trùng origin localhost, LAN hoặc production đang dùng.

## Cài và chạy

Chạy từ `block-12/api/`.

```text
npm ci
npm run build
npm test
```

Sau khi ghép A, cấu hình `.env` cho DB và bucket riêng của Block 12. Khởi tạo theo thứ tự `npm run db:generate`, `npm run db:migrate`, `npm run db:seed`, `npm run storage:check`, rồi dùng `npm run dev`. Production chạy `npm run build` và `npm start` sau khi đã build frontend. `npm run test:live` cần DB đã seed và một bucket **dành riêng cho test**. Mỗi lượt chạy thành công để lại một tin nhắn cùng một ảnh đã gắn.

## Phiên bản đã cài

Windows x64, Node `26.12.1`, npm `11.20.0`. Backend khai báo Node `>=22.12.0`; lần nghiệm thu này dùng phiên bản Node nêu trên. Tái sử dụng cấu trúc TypeScript NodeNext và các phiên bản dependency nền từ `block-11/api/package.json` và `block-11/api/tsconfig.json` tại snapshot `80303d7`, có điều chỉnh cho chat. Các service và migration của Block 11 không được đưa vào package này.

| Gói | Phiên bản thực cài | Giấy phép |
| --- | --- | --- |
| Express, ws | `5.3.0`, `8.23.1` | MIT |
| sanitize-html, htmlparser2, Zod | `2.18.2`, `10.1.0`, `4.6.7` | MIT |
| Prisma và Prisma Client | `6.12.0` cho cả hai | Apache-2.0 |
| AWS SDK S3, Sharp | `3.1178.0`, `0.35.5` | Apache-2.0 |
| Busboy, dotenv | `1.6.0`, `17.4.2` | MIT, BSD-2-Clause |
| TypeScript, tsx, Supertest | `5.9.3`, `4.23.15`, `7.3.2` | Apache-2.0, MIT, MIT |
| `@types/busboy`, `@types/express`, `@types/node`, `@types/sanitize-html`, `@types/supertest`, `@types/ws` | `1.5.5`, `5.0.6`, `24.19.4`, `2.16.2`, `6.0.3`, `8.18.2` | MIT |

## Bằng chứng và phần chờ tích hợp

`npm ci`, build và 23 kiểm thử backend đã qua. Kiểm thử HTTP/WS dùng kết nối loopback và service giả lập trong `api/tests/`. PostgreSQL, SeaweedFS, browser/Vite, LAN và demo chung đang ở trạng thái **NOT TESTED** cho lần bàn giao này. [Báo cáo kiểm thử B](../evidence/B-verification.md)

Codex dựng source, test và tài liệu Role B ngày 04/12/2026. Lần đọc và kiểm thử độc lập của thành viên nhóm chưa được ghi nhận. [BUG-002](../bugs/BUG-002.md)

## Bổ sung ghép B–C — 04/12/2026

Frontend đã import DTO/LIMITS/validation từ contracts của B. Browser đã chạy qua HTTP/WS thật của B, proxy Vite và Express static build, gồm ba tab, sanitizer, upload image-only và media route; 4/4 integration tests đạt. Tầng A chỉ giả lập trong api/tests/bc-server.ts, không thêm fallback vào production. Xem [báo cáo B–C](../evidence/BC-integration.md). Runtime A vẫn theo interface trên, chưa cần thay đổi.
