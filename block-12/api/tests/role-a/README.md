# Kiểm thử độc lập phần A

**Sau khi ghép B/C:** từ `api/` chạy `npm ci`, `npm run db:generate`, rồi `npm run test:role-a`. Không cần bootstrap scratch bên dưới; runner dùng dependencies/lockfile backend chính. `BLOCK12_A_WEED_EXE` bật SeaweedFS thật; `BLOCK12_AB_LIVE=1` chạy thêm test HTTP/WS composition production. Phần hướng dẫn bootstrap bên dưới lưu cách kiểm chứng snapshot A riêng trước tích hợp.

Harness phục vụ kiểm chứng module A khi repo chưa có package/server/contracts executable của B. Không phải ứng dụng chat tích hợp. Không tạo package/lockfile backend thứ hai để commit; dependencies cài vào `.verification/` bị Git ignore, còn `api/node_modules` là junction/symlink local. B phải đưa dependencies/scripts vào package và lockfile backend chính trước khi tích hợp.

Yêu cầu Node 22.12+, npm, Windows x64 cho binary SeaweedFS đã dùng ở lần kiểm chứng này. Node đang active trên máy có thể là 20; cần chọn Node phù hợp trước khi chạy. Các lệnh bên dưới chạy từ `block-12/`:

```powershell
node --version
node api/tests/role-a/bootstrap.mjs
node api/tests/role-a/run-postgres.mjs
```

Nếu Node không đi kèm npm, đặt `$env:npm_execpath` thành đường dẫn tuyệt đối `npm/bin/npm-cli.js` của npm có sẵn. Bootstrap dùng chính Node đang chạy để gọi npm. Dependency top-level được pin trong `dependencies.json`; lockfile scratch chỉ phục vụ lần test local, B giữ lockfile sản phẩm.

Harness tạo cluster PostgreSQL native từ `embedded-postgres` 17.12.0-beta.19, chỉ bind loopback, cổng mặc định 55432 (`BLOCK12_A_PG_PORT` để đổi). Từng lượt tạo database/tài khoản test riêng, không đọc `.env` các block khác. Test từ chối URL không có tên database `block12_a_test_<id>` và cờ `BLOCK12_A_TEST_ISOLATED=yes` do runner truyền. Fixtures có xóa dữ liệu **chỉ trong DB test đó** giữa test. Không trỏ runner vào database dùng chung.

Để kiểm chứng SeaweedFS thật và restart, tải binary 4.55 từ [release chính thức](https://github.com/seaweedfs/seaweedfs/releases/tag/4.55), rồi:

```powershell
$env:BLOCK12_A_WEED_EXE = 'C:/tools/seaweedfs-4.55/weed.exe'
node api/tests/role-a/run-postgres.mjs
```

Runner tạo key/secret/bucket Block 12 riêng trong memory, không in credential. SeaweedFS chỉ bind loopback; S3 18333, master 19333, volume 19340, filer 18888 và gRPC tương ứng. Admin UI/WebDAV/Iceberg/Lance tắt. Không tự mở firewall. Worker cleanup và media chỉ chạm bucket test. Không có `BLOCK12_A_WEED_EXE` thì phần live/restart ghi rõ NOT TESTED.

Thứ tự: typecheck → Prisma validate → migrate DB mới → test Sharp/parser/service/PostgreSQL → S3 private/probe → upload/attach/GET thật → dừng và mở lại PostgreSQL/SeaweedFS với cùng thư mục → process ứng dụng fixture mới xác minh cùng message/seq/hash và retry UUID. Không seed lại để tái tạo dữ liệu trước kiểm tra restart.

Data test/binary/log giữ trong `.verification/`, không commit. Runner dừng các process do chính nó tạo khi kết thúc. Đây là fixture HTTP Express chỉ mount handler A; không chứng minh WS, Origin/rate limit B, Quill, UI, LAN hay video người thật.

`images.test.ts`: Sharp, pixel threshold, metadata/orientation/alpha, staging, semaphore.

`database.test.ts`: Prisma trên PostgreSQL thật; storage giả có nhãn để fault injection, upload boundaries/chunked/abort, claim/cleanup race và compensation. `live.test.ts`/`live-restart.test.ts`: PostgreSQL và SeaweedFS thật.
