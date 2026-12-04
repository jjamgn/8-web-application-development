# Handoff A — DB, message/history và image/storage

**Cập nhật tích hợp 04/12/2026:** sau khi kéo B/C từ origin/main `03de39d1`, runtime tại `api/src/services/runtime.ts` đã nối đúng interface B, DTO/lỗi dùng registry contracts chung và scripts/lockfile backend đã được ghép. Báo cáo bên dưới là snapshot bàn giao A trước tích hợp; kết quả mới xem [báo cáo tích hợp](../evidence/integration.md). Bug A đổi số thành 004–006 để giữ BUG-001 của C và BUG-002 của B.

Ngày: **04/12/2026** (Asia/Saigon). Nhánh: `codex/block12-a`; nền GitHub/main `80303d7`. Source A là working tree chưa commit tại thời điểm bàn giao; không có SHA triển khai riêng để viện dẫn. Tên thật người A chưa được cung cấp.

## Phạm vi đã triển khai

- `api/prisma/`: schema, migration PostgreSQL có CHECK/FK/unique/index, seed hai phòng không phá dữ liệu.
- `api/src/repositories/`: saveMessage với row lock Room, seq trong transaction, UUID idempotency bền vững, rollback counter/claim, mapper DTO; history snapshot RepeatableRead đủ ba mode/50 tin/cursor BigInt.
- `api/src/services/`: factory tích hợp, upload/media handler và boundary types/errors của A.
- `api/src/images/`: multipart streaming, đếm bytes thực/chunked, staging private, kiểm signature/decoder/static/pixels, EXIF/alpha/resize/WebP q80, semaphore 2 running + 4 waiting.
- `api/src/storage/`: S3 object nguyên vẹn, media xác minh hash trước response, cleanup TTL/DELETING/retry/orphan/staging, khóa phối hợp CLI/worker PostgreSQL.
- `api/scripts/role-a-*.mts`, `infra/seaweedfs/`, bộ test `api/tests/role-a/`, evidence và bug report thực tế.

Không sửa contract/nguồn đề, block khác, contracts chung, app/server/realtime/content/routes của B hoặc web của C. Chưa có skeleton B/C trong snapshot nhận việc. Không tự tạo package/lock/tsconfig/.env.example backend sản phẩm để vượt quyền sở hữu B. Harness scratch là công cụ kiểm chứng A, không phải skeleton sản phẩm thay B.

## Điểm ghép B → A

```ts
import { PrismaClient } from '@prisma/client';
import { createRoleAServices } from './services/index.js';
import { S3ObjectStorage, storageConfigFromEnv } from './storage/s3-storage.js';
import { DomainError } from './services/errors.js';

const db = new PrismaClient();
const storage = new S3ObjectStorage(storageConfigFromEnv());
const a = createRoleAServices({ db, storage, tmpDir: config.uploadTmpDir });

// B đặt Origin + IP limiter trước handler; không parse multipart lần thứ hai.
app.post('/api/images', guardOrigin, uploadLimiter, a.createImageUploadHandler());
app.route('/media/images/:imageId.webp')
  .get(a.createImageMediaHandler()).head(a.createImageMediaHandler());

// B validate query, set Cache-Control:no-store và bọc {ok:true,data:...}.
const rooms = await a.listRooms();
const history = await a.getHistory({ roomId: 'chung', mode: 'after', afterSeq: '0' });

// CHỈ sau membership + prepareMessage/sanitize/fingerprint của B.
const result = await a.saveMessage(prepared);
// result đã commit; B ack result.message; broadcast chỉ khi !result.replayed.

const stopCleanup = a.startCleanupWorker(report => logger.info(report));
// Shutdown B: dừng ingress/WS, chờ tác vụ A có timeout, await stopCleanup(),
// storage.close(), await db.$disconnect().
```

`config`, `guardOrigin`, `uploadLimiter`, `logger`, `prepared` là điểm nối B phải cung cấp, không phải code A đã mount. Bootstrap một factory/DB/storage cho process. Không tạo worker mỗi request; gọi start worker lặp trên cùng service trả cùng stop handle. Worker không tự khởi động khi import.

`services/types.ts` chứa structural types khớp §6/§12 vì contracts executable của B chưa tồn tại. B có thể dùng type-only import hoặc thống nhất re-export sang contracts; không đổi wire shape. Không đưa module Prisma/storage này vào web bundle. `PreparedMessage.content.body` **phải là HTML canonical đã sanitize**; `requestHash` do B tính từ tuple có HTML gốc như contract. A không nhận/lưu/log HTML gốc, không thay B viết sanitizer hay membership.

`DomainError` có `code`, `status`, `retryable`, `toJSON()` trả đúng ErrorDto. B map bằng class/code registry, không parse SQL/error.message. Error middleware chỉ trả `{ok:false,error:error.toJSON()}` với status tương ứng; lỗi ngoài registry thành INTERNAL_ERROR. A chuyển lỗi DB chưa biết thành DATABASE_UNAVAILABLE; chỉ P2002 của đúng unique clientMessageId mới đọc lại winner thành replay. Không biến mọi unique/DB failure thành success.

Media route phải lấy `params.imageId` **không kèm `.webp`**. Handler đã kiểm UUID/query, chỉ ATTACHED có Message tham chiếu; HEAD cũng GET+verify object trước headers. Range hiện bỏ qua và trả toàn bộ 200/Accept-Ranges:none, không trả 206 giả. B giữ API/media 404 ngoài SPA fallback. URL object/key/credential không nằm trong ImageDto.

## Dependencies/scripts cần B tích hợp

Runtime đã kiểm thử trong harness: `@prisma/client=6.12.0`, `@aws-sdk/client-s3=3.1178.0`, `busboy=1.6.0`, `sharp=0.35.5`; HTTP fixture dùng `express=5.3.0`, CLI dùng `dotenv=17.4.2`. Prisma CLI cũng **6.12.0**. Type/test versions và licenses: [evidence A](../evidence/A.md), exact manifest `api/tests/role-a/dependencies.json`.

Đây là patch được kiểm thử của A để B hợp nhất/chốt lockfile, không tự thay phiên bản Quill hay major đã duyệt. `embedded-postgres` chỉ là dev fixture, không đưa vào runtime sản phẩm. Các dependency ws/sanitize-html và script dev/build/start vẫn thuộc B.

```json
{
  "db:generate": "prisma generate",
  "db:migrate": "prisma migrate deploy",
  "db:seed": "node --import dotenv/config --import tsx prisma/run-seed.mts",
  "storage:check": "node --import dotenv/config --import tsx scripts/role-a-storage-check.mts",
  "storage:cleanup": "node --import dotenv/config --import tsx scripts/role-a-cleanup.mts",
  "test:role-a": "tsx --test --test-concurrency=1 tests/role-a/images.test.ts tests/role-a/database.test.ts"
}
```

Lệnh test:role-a trực tiếp cần DB disposable/cờ guard do harness chuẩn bị. Cách chạy an toàn hiện tại: [README tests A](../../api/tests/role-a/README.md). B cần ghép runner này hoặc tách fixture thành test:live của package chính, không chạy database.test vào DB demo thật.

Cấu hình mẫu để B đưa vào `.env.example`:

```dotenv
DATABASE_URL=postgresql://block12:CHANGE_ME@127.0.0.1:5432/block12_chat?schema=public&connection_limit=5
S3_ENDPOINT=http://127.0.0.1:8333
S3_REGION=us-east-1
S3_BUCKET=block12-chat
S3_ACCESS_KEY_ID=CHANGE_ME
S3_SECRET_ACCESS_KEY=CHANGE_ME
S3_FORCE_PATH_STYLE=true
UPLOAD_TMP_DIR=C:/private/block12-staging
```

Không cần DIRECT_URL trừ provider thực sự yêu cầu. Không đọc env block cũ; B vẫn cung cấp APP_ORIGIN/HOST/PORT. Dùng Node >=22.12; lần này kiểm chứng Node **24.22.3**, npm **10.7.0**. Node mặc định ban đầu trên máy là 20.14.0; harness được chạy bằng runtime Node 24 có sẵn, không thay cấu hình hệ thống.

## Tính nhất quán và vận hành cần giữ

- Room row lock giữ đến commit; không dùng broadcast order/clock client để thay seq. Unique UUID toàn cục xử lý cả tranh chấp khác room. Replay kiểm trước claim ảnh; không claim ảnh ATTACHED lần hai.
- History recent/older/after có watermark snapshot, after giữ throughSeq qua các trang. C tự giữ contiguous syncCursor; không nâng cursor bằng older/high seq bất kỳ.
- Attach dùng thời gian DB, createdAt **>** cutoff. Cleanup mặc định cũng lấy giờ DB; <= cutoff hết hạn. Clock injection chỉ dùng test TTL.
- Claim cleanup UNATTACHED→DELETING phải **commit trước S3 delete**. Advisory transaction giữ khóa phối hợp riêng; DB writes dùng connection khác. Pool **ít nhất 2 connection**. Không bọc cả cleanup/claim/S3 trong một transaction có thể rollback lại trạng thái attachable sau khi object đã mất.
- Cleanup bounded 50 row/batch, budget scan 60s, lock transaction timeout 120s; `deferred` báo cần lượt kế tiếp. Delete retry backoff 1–60 phút. CLI exit khác 0 nếu lock bận, còn lỗi hoặc deferred; dry-run cũng phản ánh deferred. Một worker 10 phút/lần, không timer song song từ runner khác.
- Upload PUT→Image create; create lỗi phải đọc lại ID trước compensation. DB không đọc được giữ object cho orphan scan, không xóa mù. S3 timeout không kích hoạt fallback local.
- Staging marker PID bảo vệ request sống; PID reuse giữ bảo thủ. Thư mục cũ không owner mới được dọn. Symlink root bị từ chối, Windows 8.3 path hợp lệ được chấp nhận. Rm chỉ nhắm thư mục request tự sinh nằm trong root đã cấu hình.

## Kết quả, bằng chứng và phần còn lại

[Evidence A](../evidence/A.md) ghi lệnh/kết quả thực chạy và phạm vi PASS/NOT TESTED. Ba bug trong quá trình test đã sửa: [Windows staging](../bugs/BUG-004.md), [cleanup rollback](../bugs/BUG-005.md), [Busboy extra file stream](../bugs/BUG-006.md).

B còn mount HTTP, Origin/limiter, HTTP error envelope/history wrappers, WS membership/ack/broadcast/sanitizer/config/production serving, package/lock/build scripts và shutdown. C còn UI/Quill/draft/reconnect/reducer/browser tests và tài liệu nộp chung. Chưa nghiệm thu toàn Block 12, LAN, video Network, browser nhiều tab hoặc kiểm tra độc lập của người thật. Không dùng test A để ký PASS các tình huống giao diện/protocol chưa chạy.

## Phần tái sử dụng để C ghi README/agent log

Tham khảo source Block 11 tại commit **80303d7** đang checkout khi đọc: `api/src/images/prepare-image.ts` (signature, static PNG, full decode, Sharp file cache), `api/src/storage/s3-storage.ts` (S3 SDK/timeout/pagination/versioning), `infra/seaweedfs/compose.yaml` và `start-native.ps1` (mini/persistence/loopback). Mã Block 12 được viết/adapt trong thư mục riêng: bỏ title/alt/variant/chunk/photo/auth, thêm giới hạn request/file một ảnh, key images/, Image TTL, transaction chat và cleanup an toàn. Không import runtime/copy node_modules/dist/.env/evidence/data từ block cũ.

Agent: Codex trong phiên người dùng yêu cầu đọc contract và làm vai trò A. Agent viết các file A được liệt kê ở đầu handoff, chạy typecheck, PostgreSQL native, Sharp, HTTP fixture, SeaweedFS và fault tests; tham khảo tài liệu Prisma v6/Sharp/Busboy/SeaweedFS chính thức. Người dùng chưa xác nhận đã tự đọc/sửa/chạy thủ công; không ghi tên người thật hoặc câu “nhóm đã tự rà soát toàn bộ”. C có thể dùng nội dung này để tổng hợp `docs/AGENT_USAGE.md`.
