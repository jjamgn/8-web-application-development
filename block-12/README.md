# Block 12 — Realtime Chat Room

Ứng dụng chat hai phòng theo [contract đã duyệt](BLOCK12_CONTRACT.md). **Đã ghép runtime dữ liệu/ảnh A, HTTP/WebSocket B và frontend C.** PostgreSQL và SeaweedFS dùng dữ liệu/bucket riêng cho Block 12. Khi backend chưa chạy, frontend hiện lỗi kết nối và khóa gửi.

## Chạy backend và dữ liệu

Yêu cầu Node >=22.12. Tại `block-12/api/`, copy `.env.example` thành `.env` và điền PostgreSQL/bucket/key riêng; không dùng credential block cũ. Chạy SeaweedFS theo [hướng dẫn A](infra/seaweedfs/README.md), giữ nguyên data directory qua restart.

```powershell
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run storage:check
npm run dev
```

Backend mặc định 127.0.0.1:3002; APP_ORIGIN localhost dev là `http://localhost:5174`. Seed chỉ upsert tên hai phòng và giữ lịch sử/counter. Không dùng migrate reset cho DB đã có dữ liệu. `UPLOAD_TMP_DIR` là đường dẫn private ngoài web/dist; cleanup cần pool DB ít nhất hai connection. `npm run storage:cleanup -- --dry-run` thống kê trước khi chạy `npm run storage:cleanup`; server có lịch cleanup 10 phút, CLI dùng cùng advisory lock.

Production: build frontend trước, tại API chạy `npm run build` rồi `npm start`; Express phục vụ web/dist, API, media và WS cùng origin. Đặt APP_ORIGIN/HTTPS/WSS theo môi trường triển khai thực.

## Chạy frontend

Yêu cầu Node >=22.12, npm. Tại `block-12/web/`:

```powershell
npm ci
npm run dev
```

Mở http://localhost:5174. Nhập tên tự chọn; `/rooms/chung` và `/rooms/web` hỗ trợ deep link. Tên và draft chỉ nằm trong memory tab, reload cần nhập tên lại. Không có tài khoản/danh tính xác thực.

Frontend proxy `/api`, `/media`, `/ws` đến `127.0.0.1:3002`, giữ Origin. Backend B cần `APP_ORIGIN=http://localhost:5174`, route và protocol theo mục 6–8 contract. WebSocket của browser luôn dùng host của trang, không hard-code localhost trên máy khách.

Demo LAN: `npm run dev:lan`, mở `http://<IP-máy-chạy-web>:5174`; backend đặt APP_ORIGIN đúng URL đó và restart. Cấu hình firewall cho mạng nội bộ theo môi trường thực. API/kho vẫn loopback. Kiểm thử LAN chưa được xác nhận trong lượt ghép này.

Build: `npm run build`; output `web/dist/` để B phục vụ qua Express cùng HTTP/media/WS. `npm run preview` chỉ xem bundle tĩnh tại 4174, không thay backend/proxy tích hợp.

## Chạy kiểm thử backend

Tại `block-12/api/`, chạy `npm ci`, `npm run db:generate`, `npm run build` và `npm test`. Test mặc định gồm HTTP/WebSocket với service dữ liệu giả lập và Sharp/staging, không dùng DB ambient. `npm run test:role-a` tự tạo PostgreSQL disposable cho các test transaction/history/ảnh; đặt `BLOCK12_A_WEED_EXE` thành đường dẫn binary SeaweedFS 4.55 để kiểm kho thật/restart. Đặt thêm `BLOCK12_AB_LIVE=1` để chạy live test qua composition HTTP/WS production của B trong cùng môi trường cô lập. Không đưa database.test.ts vào DB demo/shared. Xem [hướng dẫn kiểm thử A](api/tests/role-a/README.md).

## Kiểm thử

```powershell
npm test
npm run test:e2e
```

Playwright dùng Chrome đã cài (`channel=chrome`), tự mở/dừng Vite 5174; cổng phải trống. Để dùng Chromium đã cài cho Playwright, đặt `$env:PLAYWRIGHT_CHANNEL='chromium'`. Report HTML trong `web/playwright-report/`, JSON/trace trong `web/test-results/` (gitignored).

`tests/mock.ts` chỉ được import bởi tests: HTTP + WS do Playwright intercept trong browser, dữ liệu giữ trong process test. **Kết quả này chứng minh hành vi frontend, không chứng minh DB transaction, sanitizer server, file decoder, room isolation phía server hay lưu bền vững.**

Live browser smoke (không dùng mock) cần backend và môi trường test thật đang chạy:

```powershell
$env:BLOCK12_LIVE='1'
$env:LIVE_BASE_URL='http://localhost:5174'
npm run test:e2e:live
```

Live smoke ghi một tin thật vào phòng Chung; dùng DB test riêng. Không đặt BLOCK12_LIVE thì test được skip có lý do. Đối chiếu SQL/SeaweedFS, restart, video và nghiệm thu nhiều tab vẫn cần nhóm thực hiện theo [kịch bản](docs/DEMO.md).

## Kiến trúc phần C

- `web/src/chat.ts`: một connection/app, join trước history, buffer event, cursor BigInt, catch-up 50 tin/trang đến watermark, đối soát 15 giây, backoff, request correlation và retry giữ payload/UUID.
- `state.ts`: merge canonical theo ID/seq/clientMessageId, chỉ tiến cursor qua khoảng liên tục; prefix cũ tải theo yêu cầu.
- `Editor.tsx`: Quill 2.0.3, toolbar giới hạn, HTML semantic, Ctrl/Cmd+Enter, kiểm IME; draft theo phòng. RichContent render các node cho phép bằng React, không chèn draft HTML thô.
- `protocol.ts`: import/re-export DTO trực tiếp từ `contracts/` của B; dùng chung LIMITS, chuẩn hóa display name, nhận diện text có nghĩa và miền seq PostgreSQL. Không còn bản DTO riêng sao chép trong C.
- File upload qua HTTP một JPEG/PNG <=5 MiB; backend vẫn phải kiểm file thực. Preview object URL được revoke khi gỡ/thay ảnh/thoát. Không gọi URL UNATTACHED để preview.

Khi mất ack: trạng thái Chưa xác nhận, không tự retry. Thử gửi lại giữ nguyên nội dung/UUID; chỉ ack hợp lệ mới ghi Đã gửi. Lỗi rõ ràng cho sửa draft; bỏ theo dõi kết quả chưa rõ có cảnh báo trùng tin. Offline vẫn soạn; gửi khóa đến join/sync hoàn tất.

## Phiên bản và nguồn

Frontend khóa React/react-dom 19.2.0 (MIT), Quill 2.0.3 (BSD-3-Clause), Vite 7.3.8 (MIT), TypeScript 5.9.3 (Apache-2.0), plugin-react 5.0.4 (MIT), Playwright 1.56.1 (Apache-2.0), tsx 4.23.15 (MIT); lockfile đi kèm. Xem LICENSE của dependency trong node_modules sau `npm ci`.

Môi trường thực kiểm tra: Windows, Node 26.13.0/npm 11.20.0, Chrome local. Tham khảo cấu hình Vite/tsconfig/Playwright và dòng phiên bản từ `block-11/web/` working copy; viết mới logic chat/UI/tests, không import runtime block cũ. HEAD repository lúc bắt đầu: `e6575184dbf1f2ce96e81c921c6f6ed38c9ee633`; các file Block 11/12 là working copy chưa commit, không coi SHA này là commit chứa chúng.

Bằng chứng kiểm thử và phạm vi còn chờ được ghi trong [bàn giao B](docs/handoffs/B.md), [bàn giao C](docs/handoffs/C.md), [kết quả kiểm chứng B](docs/evidence/B-verification.md), [kết quả kiểm chứng C](docs/evidence/role-c/verification.md) và [khai báo coding agent](docs/AGENT_USAGE.md).

## Ghép B–C khi chưa có A

Đã dùng chung contracts và kiểm thử browser qua HTTP/WebSocket thật của B (không intercept), với tầng dữ liệu/ảnh A giả lập chỉ trong tests. Chạy `npm ci` ở api và web, sau đó tại web chạy `npm run test:e2e:bc`. Bộ test tự mở/dừng cổng 3002/5174/3003; các cổng phải trống. Không dùng harness làm ứng dụng thật hoặc minh chứng lưu bền vững. Xem [báo cáo B–C](docs/evidence/BC-integration.md).

## Màu và nhóm tin theo connection

Màu avatar/tên được tính từ connectionId do server cấp, không đổi theo vị trí tin. Tin liên tiếp cùng connection trong 5 phút được ẩn avatar/tên lặp. Metadata connection được lưu tạm ở server (10.000 tin gần nhất), không thêm cột DB. Tin cũ không còn metadata dùng màu trung tính và không gom theo tên; reconnect có thể đổi màu. Xem bổ sung contract ngày 04/12/2026.
