# Bằng chứng phần A — 04/12/2026

Trạng thái: **module A đã triển khai và qua kiểm thử dưới đây; chưa nghiệm thu toàn ứng dụng A+B+C**. Người chạy: Codex theo yêu cầu người dùng; chưa có xác nhận kiểm thử độc lập bởi thành viên thật. Nhánh `codex/block12-a`, base commit `80303d7`; source A đang là working tree chưa commit, không ghi một SHA triển khai chưa tồn tại.

## Môi trường và kết quả thực chạy

Windows x64; Node **24.22.3**, npm **10.7.0**. PostgreSQL native **17.12** từ `embedded-postgres=17.12.0-beta.19`; DB `block12_a_test_91c00901cdc64d1985ed068bf74a4f66` tại loopback 55432, fixture disposable có guard. SeaweedFS native **4.55**, build `a98c9e27185cf1003eca095761a39973c60734db`; bucket riêng `block12-test-d18b9387-3b4e-41e7-9b75-c3ab5a21599f`, S3 loopback 18333. Không đọc credential/DB/data của block cũ. Process PostgreSQL/SeaweedFS do harness tạo đã được dừng khi kết thúc.

Các lệnh, tại `block-12/`, với Node đúng phiên bản trên PATH:

```powershell
node api/tests/role-a/bootstrap.mjs
$env:BLOCK12_A_WEED_EXE = '<absolute path to SeaweedFS 4.55 weed.exe>'
node api/tests/role-a/run-postgres.mjs
```

Nếu Node và npm khác installation, đặt npm_execpath như README tests. Binary dùng trong lần chạy ở `.verification/seaweedfs/weed.exe`. Chỉ đường dẫn local này; không bắt người khác có cùng user profile/runtime path. [Hướng dẫn tái lập](../../api/tests/role-a/README.md).

| Kiểm tra | Kết quả |
| --- | --- |
| Cài dependencies scratch + generate Prisma Client 6.12.0 | PASS |
| TypeScript strict/noUncheckedIndexedAccess, A modules/scripts/tests, noEmit | PASS |
| Prisma validate | PASS |
| Migrate deploy trên PostgreSQL DB mới | PASS — migration 202612040001_chat |
| Sharp/staging/semaphore + real PostgreSQL/fault HTTP tests | **23/23 PASS**, 0 skipped/cancelled, ~22.86 giây |
| S3 probe bucket/versioning/PUT/GET/hash/anonymous/Delete | PASS; anonymous HTTP **403** |
| Live PostgreSQL + SeaweedFS upload/media, TTL/orphan cleanup, storage outage | **3/3 PASS**, ~7.46 giây |
| Restart PostgreSQL + SeaweedFS + ứng dụng fixture mới, cùng data directory | **1/1 PASS**, ~5.09 giây |
| PowerShell native helper syntax parse | PASS; không thay thế chạy thủ công script |
| docker compose config -q với env mẫu | PASS cấu hình; daemon/runtime **NOT TESTED** |

Tổng **27 test PASS**, không tính schema/typecheck/probe là test riêng. [Output thực của lượt cuối](A-test-output.txt). Raw scratch binary/data/log không đưa vào source; output chia sẻ không có DSN password/key/secret.

## Đối chiếu ma trận contract

PASS ở đây luôn ghi rõ **phần A**. Mã E có B/C đồng chủ trì vẫn cần bằng chứng protocol/browser để hoàn thành E toàn hệ thống.

| E | Phần A đã kiểm chứng | Giới hạn còn lại |
| --- | --- | --- |
| E01 | Migration có hai room sau seed; seed lại giữ message/counter. | Không reset DB demo/shared. |
| E04 | Insert vi phạm CHECK rollback cả room seq và image claim; service không trả success. | WS không ack/broadcast và draft UI cần B/C. |
| E05 | 12 retry cùng UUID đồng thời chỉ một row; payload khác conflict; UUID race giữa hai room chỉ một winner, seq loser rollback. | Retry qua WS/reconnect cần B. |
| E07 | 20 send đồng thời seq liên tục; snapshot không lộ counter/message của transaction chưa commit. | Thứ tự broadcast/UI nhiều tab cần B/C. |
| E09 | 125 message; recent/older đúng trang; catch-up ba trang đến watermark 120 dù 5 tin mới commit; không mất/lặp trong service result. | Offline/reconnect/browser cursor cần B/C. |
| E14 | JPEG EXIF orientation 6 → 960×1920; PNG alpha/no upscale; WebP một output/hash, metadata EXIF/ICC không còn; ngưỡng 40M pixel hợp lệ chạy full decode. Live S3 có đúng key WebP của ảnh. | Chưa có video/GPS fixture riêng của nhóm; không coi nhãn test là bằng chứng GPS đầu vào đã được đo. |
| E15 | Text giả JPEG, SVG/GIF/WebP input, ảnh hỏng/truncated, APNG acTL và >40M pixel bị từ chối; filename/MIME giả không thay signature/decoder. | Bộ animation test kiểm phát hiện acTL; chưa kiểm mọi codec/malformed corpus. |
| E16 | PNG hợp lệ có ancillary tEXt/CRC đạt đúng 5 MiB qua, +1 trả FILE_TOO_LARGE; multipart có preamble hợp lệ đủ 6 MiB/chunked qua, +1 trả REQUEST_TOO_LARGE; file/field dư và ngắt upload không publish Image/object, staging được dọn. | Không có browser UI draft trong fixture A. |
| E18 | Hai room cùng claim một Image chỉ một commit; replay UUID có ảnh ATTACHED vẫn trả row cũ; ảnh đúng hạn hết 24h không claim được. | Ack replay qua WS cần B/C. |
| E19 | Real PG conditional claims/race/advisory lock; storage fault retry/backoff; dry-run; stale ownerless staging; regression không rollback claim sau S3 delete. **Real S3** TTL clock injection xóa unattached/orphan và giữ attached; chưa đủ 24h thật. | SDK list pagination đã triển khai, chưa benchmark >1000 object hay quá trình worker chạy 24h. PID reuse giữ bảo thủ. |
| E20 | Dừng/mở PostgreSQL và SeaweedFS cùng path; process HTTP fixture mới đọc lại đúng message.id/clientMessageId/seq và SHA-256; retry UUID replay; không seed lại trước xác minh. | Chưa có UI reload/video và chưa thử Docker/cloud/LAN. |
| E21 | ATTACHED + Message mới public; GET/HEAD MIME/length/ETag/nosniff; Range không trả 206; unattached/UUID sai 404; corrupted/missing object giả 502; **S3 network outage thật** 503/no-store. | Handler A đã chạy HTTP fixture; production routing/cache/CDN cần B. |
| E25 | Typecheck, schema/migrate, runtime modules/service/HTTP fixture và infra config theo bảng trên. | Chưa có npm ci/build/start sản phẩm, deep link, Origin/WS/LAN vì skeleton B/C chưa có. |
| E26 | Handoff A, provenance, dependency table, agent usage nội dung và 3 bug thực tế. | C tổng hợp README/DEMO/AGENT_USAGE/video và xác nhận kiểm thử người thật. |

E02/E03/E06/E08/E10/E11/E12/E13/E17/E22/E23/E24 và các phần B/C của E còn lại: **NOT TESTED bởi A**, không đánh dấu toàn bộ contract đạt nhờ build/test A xanh.

## Phiên bản/license đọc từ gói đã cài

| Gói | Phiên bản | License |
| --- | --- | --- |
| @prisma/client; prisma | 6.12.0 | Apache-2.0 |
| @aws-sdk/client-s3 | 3.1178.0 | Apache-2.0 |
| busboy | 1.6.0 | MIT (file LICENSE của package) |
| sharp | 0.35.5 | Apache-2.0 |
| express | 5.3.0 | MIT |
| dotenv | 17.4.2 | BSD-2-Clause |
| typescript | 5.9.3 | Apache-2.0 |
| tsx | 4.23.15 | MIT |
| supertest | 7.3.2 | MIT |
| embedded-postgres (dev fixture only) | 17.12.0-beta.19 | MIT wrapper; distribution binary có license riêng, không đưa vào runtime/source |
| pg (dev fixture) | 8.16.3 | MIT |
| @types/node | 24.19.4 | MIT |
| @types/express; @types/busboy; @types/supertest; @types/pg | 5.0.6; 1.5.5; 6.0.3; 8.15.6 | MIT |

Patch B cuối cùng và lockfile sản phẩm chưa được B chốt trong snapshot này. Dependency manifest của harness chỉ để tái lập kiểm chứng phần A; không mở lại major/Quill đã duyệt.

## Bug được phát hiện và sửa trong quá trình chạy

- [BUG-004](../bugs/BUG-004.md): TEMP Windows alias 8.3 bị reject như symlink.
- [BUG-005](../bugs/BUG-005.md): một transaction chung cho DB/S3 cleanup rollback lại trạng thái attachable sau external deletion.
- [BUG-006](../bugs/BUG-006.md): current FileStream bị từ chối không có error listener, malformed multipart gây uncaughtException.

Các fault test/clock injection có nhãn, chỉ ở tests; không có endpoint fault công khai hoặc fallback mock trong module sản phẩm. Chưa khẳng định đã kiểm thủ công ứng dụng bởi người thật, production, HTTPS/WSS, Docker, multi-instance hoặc chạy soak test 24 giờ.
