# Block 12 — Realtime Chat Room: contract nhóm A/B/C

> **Trạng thái: APPROVED — người dùng đồng ý toàn bộ đề xuất D01–D18 ngày 04/12/2026.**
>
> Baseline đã duyệt: ứng dụng riêng trong `block-12/`; React/Express/TypeScript, Prisma/PostgreSQL, WebSocket native + `ws`, Quill 2.0.3, HTML đã sanitize, hai phòng tạo sẵn, không đăng nhập; SeaweedFS lưu nguyên object WebP, không chia mảnh; cả ba thành viên A/B/C đều lập trình và kiểm thử phần mình.
>
> Contract này cụ thể hóa baseline thành quy tắc triển khai, điểm ghép và nghiệm thu. **Duyệt thiết kế không đồng nghĩa sản phẩm đã được triển khai hoặc kiểm chứng.** Thay đổi hành vi, protocol, schema hay phạm vi phải cập nhật contract và thống nhất với nhóm trước khi code.

## 1. Nguồn đề và cách hiểu phạm vi

- Nguồn: [Realtime Web Application.html](<docs/Realtime Web Application.html>), 39 slide. Slide 35–37 quy định bài tập/sản phẩm; slide 11–20, 24–28 và 30–33 giải thích các ràng buộc và lựa chọn thiết kế, gồm nội dung trong thẻ tương tác và ghi chú giảng.
- File nằm trong thư mục Block 12 nhưng tiêu đề nguồn ghi “Block 11, tuần 10”. Nhóm dùng tên **Block 12 — Realtime Chat Room** theo cách tổ chức repository; không sửa nội dung đề để che điểm lệch tên.
- Bài độc lập về source chạy, dữ liệu và triển khai. Đề kết hợp kiến thức block trước, không bắt buộc tiếp tục Restaurant App hay Photo Gallery.
- Được tham khảo Block 6/7 về SPA/API, Block 8/9 về DB/validation và Block 11 về xử lý ảnh/SeaweedFS. Không sửa các block đó khi thực hiện Block 12.
- Không sao chép cả schema/migration của Block 11; không dùng dữ liệu, bucket hoặc credential thật của block cũ làm dữ liệu mặc định cho bài mới.
- Những ngưỡng dung lượng, thời hạn, tên endpoint/event trong tài liệu này là **quyết định nhóm**, không khẳng định giảng viên bắt buộc các giá trị đó.

### 1.1. Yêu cầu bắt buộc của đề

| Mã | Yêu cầu |
| --- | --- |
| R01 | Ít nhất hai phòng tạo sẵn; lịch sử độc lập, còn sau reload và restart server. |
| R02 | Nhập tên hiển thị, chọn phòng; tin mới xuất hiện trên các tab cùng phòng. |
| R03 | Server chỉ cho connection gửi/nhận trong phòng đã tham gia; không broadcast toàn hệ thống rồi để client lọc. |
| R04 | Lưu DB thành công rồi mới ack thành công/phát; retry cùng tin không tạo bản ghi trùng. |
| R05 | Đổi phòng, mất mạng, reconnect không gây mất/lặp tin trong phần lịch sử cần đồng bộ. |
| R06 | Editor bên thứ ba hỗ trợ đoạn văn, đậm, nghiêng, danh sách, link; lưu format/version. |
| R07 | Server validate/sanitize theo allowlist trước lưu/phát; nội dung độc hại không được thực thi. |
| R08 | Mỗi tin tối đa một ảnh; xác thực nội dung file; upload HTTP và message tham chiếu imageId. |
| R09 | Upload lỗi giữ draft; tin chỉ text hoặc chỉ ảnh hợp lệ; tin rỗng hoàn toàn bị từ chối. |
| R10 | Kiểm thử nhiều tab, DB/storage thật, lỗi DB, mất mạng, retry, file giả, XSS, restart. |
| R11 | Source/hướng dẫn, thiết kế/giới hạn, khai báo dùng agent, video Network, đối chiếu DB/storage và ít nhất một bug report thực tế. |

### 1.2. Ngoài phạm vi

Đăng nhập/tài khoản, phân quyền người dùng, phòng riêng, quản lý phòng, direct message, online/presence, typing indicator, read receipt, sửa/xóa message, nhiều ảnh/tin, tìm kiếm tin, emoji picker, thông báo hệ điều hành, CRDT/OT, nhiều application instance và Redis/message broker. Không mang gallery, follow, favorite, collection, avatar hoặc chia mảnh object từ Block 11 sang bài này.

Kiểm tra membership là ràng buộc connection của bài, không phải xác thực danh tính hoặc quyền truy cập phòng riêng. Hai phòng đều công khai; HTTP lịch sử công khai theo roomId hợp lệ.

## 2. Sổ quyết định đã duyệt

| Mã | Quyết định | Lý do và hệ quả |
| --- | --- | --- |
| D01 | Phạm vi đúng Chat Room cốt lõi; không thêm chức năng mục 1.2. | Tập trung yêu cầu realtime, rich text và ảnh. |
| D02 | React + Vite + TypeScript; Express + TypeScript; Prisma + PostgreSQL/Supabase. | Giữ công nghệ đã có kinh nghiệm; dự án và DB riêng. |
| D03 | `ws` ở server, WebSocket native ở browser; một server. | Thấy rõ lifecycle/frame; nhóm tự làm reconnect, membership và ack. |
| D04 | Seed hai phòng `chung`/“Chung”, `web`/“Web”; một phòng/connection. | Không có nghiệp vụ quản lý phòng. |
| D05 | Display name trim 1–50 Unicode code point, cho trùng. | Chỉ là nhãn; không dùng làm identity/ownership. |
| D06 | Quill **2.0.3**, BSD-3-Clause, component React bọc trực tiếp. | Đủ định dạng yêu cầu; không thêm wrapper React không cần thiết. |
| D07 | HTML đã sanitize là nội dung chuẩn duy nhất; format `html`, version `1`. | DB, lịch sử, ack, event dùng cùng nội dung; Delta chỉ được dùng tạm cho editor/draft trong memory. |
| D08 | Server dùng `sanitize-html` với allowlist ở mục 5. | Không tin toolbar hoặc dữ liệu browser. |
| D09 | HTML vào ≤10 KiB UTF-8; frame JSON vào ≤16 KiB. | Giới hạn tài nguyên; kiểm tra bytes thực, không dùng số ký tự thay bytes. |
| D10 | Tin chờ: Đang gửi / Đã gửi / Chưa xác nhận / Lỗi; retry thủ công. | Không báo thành công chỉ vì gọi socket.send. |
| D11 | UUID clientMessageId, DB unique; retry giữ ID/payload; khác payload trả conflict. | Chống trùng bền qua reconnect/restart và tranh chấp đồng thời. |
| D12 | Lịch sử HTTP 50 tin/trang; tải tin cũ; reconnect tải đủ phần thiếu. | Không dùng duy nhất trang gần nhất để phục hồi. |
| D13 | `seq` tăng trong từng phòng, cấp trong transaction lưu tin. | Thứ tự thống nhất, không phụ thuộc đồng hồ client hoặc thứ tự broadcast. |
| D14 | SeaweedFS S3, bucket Block 12 riêng; một object đầy đủ/ảnh WebP. | Tận dụng hạ tầng, giảm phần ghép mảnh ngoài trọng tâm. Không fallback local. |
| D15 | Một JPEG/PNG tĩnh ≤5 MiB, ≤40M pixels; xoay EXIF, bỏ metadata, WebP q80, cạnh dài ≤1920, không upscale. | Ảnh được kiểm chứng và chuẩn hóa; không giữ bản gốc bền vững. |
| D16 | UNATTACHED → ATTACHED trong transaction lưu tin; một ảnh/một tin; dọn ảnh chưa dùng sau 24 giờ. | Không gắn ảnh hai lần; kiểm soát object mồ côi. |
| D17 | Draft theo phòng trong memory tab; reload mất draft chưa gửi; mất mạng vẫn soạn, khóa gửi đến khi đồng bộ xong. | Đổi phòng/upload lỗi không mất nội dung, không cần lưu draft bền vững. |
| D18 | HTTP/media/WS cùng origin, localhost và LAN; một instance; dữ liệu bền vững. | Dễ chạy/demo; production dùng HTTPS/WSS. |

## 3. Nền source, dependency và cấu trúc

### 3.1. Tái sử dụng và khóa phiên bản

- Dựng skeleton gọn trong `block-12/`, không copy node_modules, dist, .env, test report, evidence hoặc dữ liệu thật từ block khác.
- Khi lấy module/cấu hình từ Block 11, README ghi đường dẫn nguồn, commit nếu có và phần đã sửa. Nếu nguồn là working copy chưa commit, phải ghi đúng điều đó; không bịa SHA.
- Không import runtime từ `../../block-11/`; module được tái sử dụng phải nằm trong bài mới và có test phù hợp.
- Tham chiếu phiên bản hiện có: Express 5, React 19, Vite 7, TypeScript 5, Prisma/client **6.12.0** đồng bộ. Quill khóa **2.0.3**.
- Dependency mới: `ws` dòng 8, `sanitize-html` dòng 2; dùng `busboy`, `sharp`, `@aws-sdk/client-s3`, `zod` phù hợp module tái sử dụng. Không thêm express-session/bcrypt/JWT cho bài này.
- **B** chốt patch chính xác và lockfile backend; **C** chốt patch frontend tại mốc dựng nền. Ghi bảng phiên bản thực cài, license, Node/npm đã kiểm chứng vào README trước khi tách nhánh. Không dùng `latest`, không ghi “đã test” cho phiên bản chưa chạy. Đổi major hoặc Quill 2.0.3 cần sửa contract; chốt patch tương thích là công việc triển khai đã được giao.
- Baseline môi trường phát triển: Node 22.12+ đáp ứng Vite 7; ghi phiên bản thực nghiệm thu. `npm ci` phải tái lập được dependencies.

Tham khảo chính thức: [ws](https://github.com/websockets/ws), [Quill quickstart](https://quilljs.com/docs/quickstart), [getSemanticHTML](https://quilljs.com/docs/api#getsemantichtml), [Quill license](https://github.com/slab/quill/blob/main/LICENSE), [sanitize-html](https://github.com/apostrophecms/apostrophe/tree/main/packages/sanitize-html).

### 3.2. Cấu trúc và quyền sở hữu

```text
block-12/
  BLOCK12_CONTRACT.md
  README.md
  contracts/                 # B: types, schemas, constants, error codes
  api/
    prisma/                  # A: schema, migration, seed
    src/
      app.ts                 # B: Express, mount HTTP, static frontend
      server.ts              # B: HTTP server + WS upgrade, shutdown
      config/                # B
      routes/                # B: HTTP handlers, gọi service A
      realtime/              # B: connection, membership, dispatch, broadcast
      content/               # B: validation, sanitizer, request fingerprint
      services/              # A: message/history/image service
      repositories/          # A: Prisma queries, transactions
      images/                # A: parser/staging/decoder/Sharp
      storage/               # A: S3/media/cleanup
    scripts/                 # A: storage check/cleanup; B: runner/config
    tests/                   # A/B: test chia theo module sở hữu
    package.json             # B, gồm lockfile/tsconfig/.env.example
  web/                       # C: toàn bộ frontend và browser tests
  infra/seaweedfs/            # A: cấu hình/hướng dẫn chạy bền vững
  docs/
    Realtime Web Application.html   # nguồn, không sửa
    handoffs/A.md, B.md, C.md
    evidence/                # mỗi người ghi bằng chứng phần mình
    bugs/                    # bug report thực tế
    AGENT_USAGE.md
    DEMO.md
```

Contracts phải có module boundary/build path dùng được ở cả web/API; không đưa Prisma, filesystem, secret hoặc S3 SDK vào bundle frontend. B và C kiểm tra điều này ở mốc skeleton.

## 4. Mô hình dữ liệu và tính nhất quán

### 4.1. Schema logic

| Model | Trường và constraint |
| --- | --- |
| Room | `id` string PK (`chung`, `web`), `name`, `lastSeq` BigInt default 0, `createdAt`. |
| Message | `id` UUID PK server sinh; `roomId` FK; `seq` BigInt; `clientMessageId` UUID **global unique**; `displayName` varchar(50); `format`=`html`; `version`=1; `body` text đã sanitize; `requestHash` SHA-256; `imageId` UUID nullable **unique** FK; `createdAt` UTC do server/DB đặt. Unique `(roomId,seq)`, index `(roomId,seq)`. |
| Image | `id` UUID ngẫu nhiên PK; `storageKey` unique server sinh; `status` enum UNATTACHED/ATTACHED/DELETING; `mimeType`=`image/webp`; `width`, `height`, `bytes`; `sha256`; `createdAt`; `attachedAt?`; `deleteAttempts` default 0; `nextDeleteAt?`. Index `(status,createdAt)`, `(status,nextDeleteAt)`. |

- Message là bên giữ FK `imageId`; không thêm quan hệ image/message mơ hồ có hai nguồn ownership. `status` và FK phải được cập nhật cùng transaction.
- Không có User/Session/Photo/Variant/ChunkManifest, không lưu bytes ảnh/base64 vào DB.
- BigInt `seq`, `lastSeq` được serialize thành **chuỗi thập phân** ở JSON để tránh mất chính xác. So sánh bằng BigInt, không so sánh chuỗi từ điển hoặc ép Number không an toàn.
- UUID và cursor sai định dạng bị từ chối. Cursor seq không âm, decimal chuẩn (`0` hoặc số không có zero đầu), nằm trong miền BigInt PostgreSQL.
- Migration thiết lập FK, unique và CHECK phù hợp: seq >0, lastSeq ≥0, bytes/dimensions >0, format/version hợp lệ; không chỉ dựa validation phía browser.
- Seed idempotent chỉ upsert hai phòng/tên; **không reset lastSeq, xóa message hoặc reset DB**.

### 4.2. Transaction lưu message

1. B validate frame, xác nhận room hiện tại và displayName, chuẩn hóa/sanitize, tính requestHash; chưa phát event.
2. A kiểm tra clientMessageId đã tồn tại. Nếu cùng requestHash trả message cũ `replayed=true`; khác hash trả `MESSAGE_ID_CONFLICT`, không tiết lộ nội dung message khác.
3. Trong transaction, khóa hàng Room đích (hoặc atomic update lấy `lastSeq+1` với khóa giữ đến commit), kiểm tra lại ID; cấp seq kế tiếp bằng cập nhật lastSeq **trong cùng transaction**. Không dùng sequence global/auto-increment đơn độc để suy ra thứ tự commit trong phòng.
4. Nếu có imageId: conditional update `UNATTACHED` và `createdAt > now−24h` sang ATTACHED. Lưu attachedAt. Tại đúng thời điểm hết hạn, ảnh không còn được claim. Không được claim Image DELETING/ATTACHED hoặc không tồn tại.
5. Tạo Message, commit cả message/room counter/image claim. Rollback không tiêu thụ seq, không làm ảnh chuyển ATTACHED.
6. Chỉ sau commit, B ack và broadcast DTO canonical. DB lỗi: không ack thành công, không broadcast.

Unique constraint là lớp quyết định cuối cùng cho hai request cùng clientMessageId. Khi unique conflict, rollback transaction thua, đọc lại bản thắng rồi so hash; không nuốt mọi lỗi DB thành replay. Hai tin khác nhau cùng claim một imageId: chỉ một tin được commit, tin còn lại nhận IMAGE_UNAVAILABLE; room counter của transaction thua rollback.

`requestHash` là SHA-256 của JSON tuple có thứ tự cố định: `[roomId, normalizedDisplayName, format, version, originalBody, imageIdOrNull]`. `originalBody` là chuỗi HTML đầu vào nguyên vẹn sau kiểm tra kiểu/bytes, không trim hay stringify lại tùy tiện. Không lưu HTML thô vào DB/log. Hash chỉ phục vụ so sánh retry, không phải danh tính hay secret. Retry phải giữ payload đã đóng băng, không tái xuất HTML từ editor đang thay đổi.

Không cập nhật body/name/image của message đã commit khi replay; không broadcast lại replay. Mất ack thì client tự khôi phục bằng ack replay và lịch sử.

### 4.3. Snapshot lịch sử

Recent/history đọc Room.lastSeq và Message trong snapshot nhất quán (transaction read-only REPEATABLE READ hoặc một câu SQL tương đương). Tại highWaterSeq=N, mọi tin seq≤N của phòng đã commit và không có tin commit muộn lọt vào khoảng cũ. Không xóa message trong baseline nên seq một phòng liên tục từ 1 đến lastSeq.

## 5. Rich content và validation

- Quill toolbar: bold, italic, ordered list, bullet list, link; paragraph là mặc định. Không heading, màu, font, align, video, image embed, code block.
- Lấy HTML bằng `getSemanticHTML()`; kiểm thử riêng danh sách có/không thứ tự và paste từ ứng dụng khác. Không dùng CSS/class riêng của editor làm điều kiện để hiển thị lịch sử đúng.
- Body đầu vào tối đa **10.240 bytes UTF-8**, gồm cả markup; đo bằng TextEncoder/Buffer.byteLength tương ứng. Frame vào tối đa **16.384 bytes** sau reassembly; client kiểm tra cả JSON đã escape vì frame có thể lớn hơn body.
- Server sanitize chỉ cho `p, br, strong, em, ul, ol, li, a`; normalize `b→strong`, `i→em` nếu cần. Chỉ giữ `href` cho a, scheme `http/https/mailto`; loại URL tương đối, protocol-relative, javascript/data/vbscript, event handler, style, class, id. Không dùng allowlist mặc định rộng của thư viện.
- Bỏ hoàn toàn nội dung script/style và các thành phần không phải text hợp lệ; unwrap/loại thẻ không hỗ trợ theo cấu hình sanitizer thống nhất. Không viết regex sanitizer.
- Link mở cùng tab theo mặc định. Nếu renderer chọn mở tab mới phải dùng thuộc tính cố định `rel="noopener noreferrer"`; không giữ target/rel do người gửi cung cấp.
- Kiểm tra lại kích thước body sau sanitize ≤10.240 bytes; nếu sanitizer làm output vượt giới hạn, từ chối CONTENT_TOO_LARGE, không cắt giữa markup.
- Sau sanitize, trích text bằng parser, decode entity, coi khoảng trắng/NBSP/zero-width-only là rỗng. Không ảnh + text rỗng → EMPTY_MESSAGE; có ảnh hợp lệ + text rỗng → lưu `body=""`. Không dùng riêng `.length` của HTML.
- DisplayName chuẩn hóa Unicode NFC, trim, 1–50 code point; từ chối control characters và tên chỉ có ký tự trắng/vô hình. Render name bằng React text, không HTML.
- `content` luôn `{format:"html",version:1,body:string}`. Reject format/version lạ ở request; renderer gặp message format/version chưa hỗ trợ phải hiện placeholder an toàn, không chèn body thô.
- Chỉ render HTML canonical nhận từ server. Tin Đang gửi hiển thị preview text thuần (React escape), không dangerouslySetInnerHTML của draft thô. Rich HTML nằm trong một renderer dùng chung có policy rõ ràng.
- Lỗi schema/key dư không được silently accept. Sanitization loại phần không được phép nhưng giữ phần hợp lệ; message sau lọc rỗng vẫn phải bị từ chối nếu không có ảnh.

## 6. DTO và quy ước giao tiếp chung

```ts
type Seq = string; // decimal BigInt trên wire
type Content = { format: 'html'; version: 1; body: string };
type ImageDto = {
  id: string; url: string; mimeType: 'image/webp';
  width: number; height: number; bytes: number;
};
type MessageDto = {
  id: string; roomId: 'chung' | 'web'; seq: Seq;
  clientMessageId: string; displayName: string;
  content: Content; image: ImageDto | null; createdAt: string;
};
type RoomDto = { id: 'chung' | 'web'; name: string };
type ErrorDto = { code: string; message: string; retryable: boolean };
```

- `createdAt` ISO-8601 UTC; client chỉ format hiển thị. Không nhận id/seq/createdAt/storageKey từ client.
- Image URL tương đối `/media/images/:imageId.webp`, không trả S3 endpoint/key/credential. Không có original URL.
- DB row phải đi qua mapper; không trả requestHash hoặc lỗi stack/SQL trong DTO.
- HTTP JSON: `{ok:true,data:...}` hoặc `{ok:false,error:ErrorDto}`. Mọi response lỗi có status đúng; không trả lỗi nghiệp vụ dưới 200.
- WS envelope version `v:1`. Event/request names và field names bên dưới là contract nhóm, không phải endpoint được đề cung cấp.

## 7. HTTP contract

| Method/path | Request | Success |
| --- | --- | --- |
| GET `/api/health` | Không body | 200 `{status:"ok"}` cho liveness; không tuyên bố DB/storage sẵn sàng nếu chưa probe. |
| GET `/api/rooms` | Không query | 200 `{items:RoomDto[]}`, đúng hai phòng, thứ tự Chung rồi Web. |
| GET `/api/rooms/:roomId/messages` | Query phân trang dưới đây | 200 HistoryData. |
| POST `/api/images` | Multipart đúng một file field `image` | 201 `{image:ImageDto,expiresAt:string}` sau object và DB UNATTACHED thành công. |
| GET/HEAD `/media/images/:imageId.webp` | UUID hợp lệ, không query | 200 WebP nếu image tồn tại, ATTACHED; HEAD không body. |

### 7.1. Phân trang lịch sử

Page size cố định **50**, không nhận tùy ý `limit`. Ba mode loại trừ nhau:

| Mode | Query | Quy tắc |
| --- | --- | --- |
| Recent | Không có beforeSeq/afterSeq/throughSeq | Snapshot N=lastSeq; chọn tối đa 50 tin cuối ≤N, trả items tăng seq. highWaterSeq=N, hasMore cho biết còn tin cũ hơn đầu items. |
| Older | `beforeSeq=S` | Chọn tối đa 50 tin seq<S, lấy từ gần S về trước rồi trả tăng seq. nextCursor=seq đầu items nếu còn trang cũ. |
| Catch-up đầu | `afterSeq=C` | Snapshot N=lastSeq; chọn tối đa 50 tin C<seq≤N tăng dần. highWaterSeq=N cố định cho lượt. |
| Catch-up tiếp | `afterSeq=C&throughSeq=N` | Giữ đích N từ trang đầu, lấy tiếp C<seq≤N. Không tự đổi highWaterSeq khi tin mới xuất hiện. |

```ts
type HistoryData = {
  roomId: string;
  mode: 'recent' | 'older' | 'after';
  items: MessageDto[]; // luôn tăng seq
  highWaterSeq: Seq;
  hasMore: boolean;
  nextCursor: Seq | null;
};
```

- Với after: nextCursor=seq cuối items nếu hasMore, nếu hết thì null. Client biết cursor hoàn tất là highWaterSeq. Không trả hasMore=true khi items rỗng.
- Với recent/older: hasMore/nextCursor chỉ hướng về lịch sử cũ, không dùng như cursor reconnect. Room rỗng trả items=[], highWaterSeq="0", hasMore=false, nextCursor=null.
- beforeSeq=1 trả rỗng hợp lệ; afterSeq=lastSeq trả rỗng hợp lệ. afterSeq/throughSeq vượt lastSeq, throughSeq<afterSeq, kết hợp before+after/through hoặc query/key dư → 400 INVALID_CURSOR/INVALID_QUERY. Client báo lỗi cursor không nhất quán và tải recent mới, không quay vòng vô hạn.
- Older trả highWaterSeq của snapshot đọc hiện tại để quan sát; **không được dùng nó để nâng cursor đồng bộ**, vì response chỉ chứa tin cũ.
- R01 là lưu toàn bộ lịch sử trên server; lần đầu chỉ hiển thị 50 tin mới nhất là lựa chọn UI, không xóa hoặc giới hạn DB còn 50 tin.
- History/rooms dùng Cache-Control: no-store để không đồng bộ bằng response cũ từ cache.

### 7.2. Status và mã lỗi

| Status | Code điển hình |
| --- | --- |
| 400 | INVALID_REQUEST, INVALID_QUERY, INVALID_CURSOR, INVALID_MULTIPART |
| 403 | ORIGIN_NOT_ALLOWED |
| 404 | ROOM_NOT_FOUND, IMAGE_NOT_FOUND |
| 409 | MESSAGE_ID_CONFLICT, IMAGE_UNAVAILABLE |
| 413 | CONTENT_TOO_LARGE, FILE_TOO_LARGE, REQUEST_TOO_LARGE |
| 415 | UNSUPPORTED_IMAGE_TYPE |
| 422 | EMPTY_MESSAGE, INVALID_IMAGE, IMAGE_DIMENSIONS_EXCEEDED, UNSUPPORTED_CONTENT_VERSION |
| 429 | RATE_LIMITED, kèm Retry-After cho HTTP |
| 500 | INTERNAL_ERROR |
| 502 | MEDIA_INTEGRITY_ERROR |
| 503 | DATABASE_UNAVAILABLE, STORAGE_UNAVAILABLE |

Trong HTTP history/upload không xuất hiện tất cả các mã trên; B dùng cùng registry lỗi cho HTTP/WS. retryable=true chỉ cho lỗi tạm thời có thể gửi lại cùng payload, không cho lỗi validation/conflict.

## 8. WebSocket protocol và lifecycle

### 8.1. Connection

- Upgrade path `/ws`, cùng HTTP server với Express. Browser dùng scheme theo trang: http→ws, https→wss. Vite proxy `/ws` bật `ws:true`; proxy `/api` và `/media` cùng backend.
- Kiểm tra Origin bằng APP_ORIGIN allowlist trước Upgrade; browser origin sai hoặc thiếu bị từ chối. Công cụ test WS phải gửi Origin đúng. Đây là kiểm soát browser origin, không chứng minh người gửi là người dùng tin cậy.
- Chỉ nhận text JSON; binary close 1003, frame quá 16 KiB close 1009; JSON/envelope không hợp lệ gửi error nếu có thể rồi close 1007. Không bật permessage-deflate trong baseline.
- Server gán connectionId UUID mới mỗi connection. Sau connect chưa có membership; client phải join trong 10 giây, nếu không close 1008.
- Server gửi protocol ping mỗi 30 giây; thiếu pong qua một chu kỳ tiếp theo thì terminate và dọn membership. Browser tự trả pong; không tự tạo application ping thay protocol heartbeat.
- Client reconnect có backoff 1,2,4,8, tối đa 15 giây, jitter ±20%; một timer duy nhất, hủy khi đóng chủ động/unmount. Reconnect thành công phải join lại và catch-up trước khi cho gửi.
- Server cap socket.bufferedAmount 1 MiB; vượt thì close 1013 để client reconnect/catch-up, không âm thầm bỏ event. Giới hạn số connection 200/process; vượt từ chối Upgrade 503. Đây là baseline demo một instance, không phải cam kết tải production.

### 8.2. Envelope

```ts
// Client → server
type ClientFrame = {
  v: 1;
  type: 'room:join' | 'room:leave' | 'message:send';
  requestId: string; // UUID duy nhất cho mỗi lần gửi request
  payload: unknown;
};
// Server → client: ack thành công
type Ack = {
  v: 1; type: 'ack'; requestId: string;
  data: unknown;
};
// Server → client: lỗi request
type WsError = {
  v: 1; type: 'error'; requestId: string | null;
  error: ErrorDto;
};
```

requestId tương quan từng attempt; clientMessageId tương quan một message nghiệp vụ, tồn tại qua retry/reconnect. Không dùng connectionId/requestId làm unique chống trùng message.

### 8.3. Events cụ thể

| Chiều/type | Payload/data | Hành vi |
| --- | --- | --- |
| S→C `connection:ready` | top-level `data:{connectionId,protocolVersion:1}` | Gửi sau Upgrade; chưa đồng nghĩa đã join. Không requestId. |
| C→S `room:join` | `{roomId,displayName}` | Validate room/name; chuyển membership nguyên tử khỏi phòng cũ sang phòng mới; ack `{room:RoomDto,displayName,connectionId}`. Join cùng phòng/name idempotent. |
| C→S `room:leave` | `{roomId}` | Phải khớp room hiện tại; gỡ membership, ack `{roomId}`. Nếu đã không ở phòng nào, ack idempotent cho room hợp lệ. |
| C→S `message:send` | `{roomId,clientMessageId,displayName,content,imageId:null|string}` | room/name phải trùng membership; gọi service lưu sau sanitize; ack `{message:MessageDto,replayed:boolean}`. |
| S→C `message:new` | top-level `data:{message:MessageDto}` | Gửi đến các connection đang ở đúng phòng tại lúc dispatch, gồm người gửi. Không requestId. |

- Các server event luôn có `v:1`. Không gửi danh sách connection/name của người khác; không có presence event.
- `room:join` với room/name sai giữ nguyên membership cũ; client vẫn xử lý kết quả theo generation của lần chọn phòng.
- `message:send` chưa join → NOT_JOINED; room khác → ROOM_MISMATCH; name khác → DISPLAY_NAME_MISMATCH. Không nhận key dư, không sửa membership ngầm từ frame gửi tin.
- B xử lý request trên mỗi connection bằng hàng đợi tuần tự (bao gồm chờ transaction) để join/leave/send không vượt nhau khi handler async. Queue tối đa 20 request chờ, vượt trả RATE_LIMITED/close 1013; không giữ hàng đợi vô hạn.
- Nếu disconnect khi đang transaction: transaction có thể commit; xử lý kết quả vẫn broadcast cho phòng và client reconnect tự đối chiếu. Không coi tab đóng là bằng chứng DB rollback.
- Sau commit, B gửi ack nếu sender còn mở và broadcast các socket đích còn mở. Ack và event có thể được client xử lý theo bất kỳ thứ tự nào; reducer phải idempotent.
- Socket đã rời phòng không còn là đích broadcast mới. Frame đã gửi trước khi leave có thể còn trên mạng; client kiểm room và generation để không đưa tin phòng cũ vào màn hình mới.
- Gửi lỗi riêng một socket không làm hủy message đã commit. Nếu lỗi tầng dispatch làm không thể xác định những socket nào đã nhận, đóng các connection phòng đó (1011) để ép đồng bộ lại; không rollback giả dữ liệu đã commit.
- Giới hạn 60 message:send/phút/connection và 20 join/leave/phút/connection; tính cả attempt/retry để hạn chế flood. Limiter process-memory được reset khi restart, không phải bảo vệ abuse toàn diện.

### 8.4. Timeout và retry

- Client chờ ack tối đa 10 giây. Hết hạn hoặc disconnect trước ack: hiển thị **Chưa xác nhận**, không khẳng định gửi thất bại.
- Nút Thử gửi lại chỉ bật khi connection đã join/đồng bộ xong đúng phòng; dùng clientMessageId và payload gốc, requestId mới. Không tự tạo message mới.
- Lỗi validation/conflict → Lỗi, hiển thị thông báo; không retry nguyên trạng. Cho đưa nội dung về editor để sửa và tạo lần gửi mới với clientMessageId mới. Giữ bản gốc để người dùng không mất dữ liệu.
- Nếu ack hoặc lịch sử/event canonical khớp clientMessageId, hợp nhất một hàng. Riêng nhãn **Đã gửi** cho attempt đang chờ chỉ đổi sau ack thành công có message.id; nếu đã thấy bản ghi qua history/event nhưng mất ack, giữ Chưa xác nhận cho đến retry nhận ack. Không tạo hai bubble cho hai biểu diễn đó.
- Chưa xác nhận với ảnh không được upload lại tự động: message có thể đã commit và image đã ATTACHED; replay phải được xử lý trước bước claim image mới.

## 9. Đồng bộ client, thứ tự và đổi phòng

### 9.1. State tối thiểu

Mỗi phòng giữ `messagesById`, ánh xạ `clientMessageId`, `syncCursor`, draft, pending attempts và trạng thái tải lịch sử cũ. Socket/store có một owner ở cấp ứng dụng; không mở socket mới cho từng render/room.

`syncCursor` là seq cao nhất **đã xác nhận đầy đủ từ baseline trở về sau**, không phải max(seq) bất kỳ nhận được. Hợp nhất theo message.id; seq xác định thứ tự canonical, pending chưa có seq ở cuối. Một seq/ID không được xuất hiện hai lần; cùng ID nhưng dữ liệu canonical khác là lỗi invariant phải ghi nhận.

### 9.2. Mở phòng lần đầu

1. Tăng generation của thao tác chọn phòng, chuyển UI sang Joining và khóa gửi. Gắn listener trước khi gửi join; không đợi history xong mới nghe socket.
2. Buffer event của phòng đang join ngay từ khi gửi request join; sau ack join thành công, GET recent snapshot đến N. Không bỏ event chỉ vì ack/history chưa về.
3. Merge recent và event theo ID; recent là baseline gồm 50 tin gần nhất. Không bắt buộc tải toàn bộ prefix cũ trước khi sử dụng; nút “Tải tin cũ” truy cập prefix còn lại.
4. Đặt syncCursor=N sau khi recent đã merge đầy đủ. Event >N được đưa vào bộ hợp nhất; chỉ nâng cursor qua dãy seq liên tục N+1, N+2…; gap thì catch-up.
5. Khi không còn gap đã biết và joined đúng generation, chuyển Synced, mở gửi. Response/event của generation cũ không sửa phòng hiện tại.

### 9.3. Reconnect hoặc trở lại phòng có cache

1. Socket mới, chờ ready, join phòng đang chọn; khóa gửi và tiếp tục nhận/buffer event.
2. GET afterSeq=syncCursor. Trang đầu chốt highWaterSeq=N, trang sau giữ throughSeq=N. Lặp đến hasMore=false; không dừng sau 50 tin.
3. Merge từng trang và event; chỉ cập nhật cursor tới phần liên tục đã nhận. Trang lỗi giữ dữ liệu/cursor đã xác nhận, cho retry đúng vị trí.
4. Đạt N rồi xử lý event >N; nếu có gap tiếp tục catch-up. Có thể cần thêm một lượt để bắt tin mới trong khi đồng bộ.
5. Gỡ listener cũ/timer cũ khi socket đóng; không đăng ký thêm listener mỗi lần reconnect mà bỏ cleanup.

Không nâng cursor bằng highWaterSeq của older response, bằng ack seq xa hơn gap, hoặc chỉ bằng max event nhận được. Khi quay lại phòng cache sau thời gian không join, phải catch-up; không hiển thị cache như dữ liệu đã mới nhất.

### 9.4. Phát hiện gap và cửa sổ commit–broadcast

- Event seq lớn hơn syncCursor+1 kích hoạt catch-up single-flight. Out-of-order event hợp lệ được giữ đến khi khoảng thiếu đã được lấp.
- Trong phòng hiện tại, mỗi 15 giây khi tab visible và khi tab trở lại visible, thực hiện catch-up HTTP từ syncCursor (single-flight). Đây là bước đối soát cho trường hợp DB đã commit nhưng broadcast cuối bị lỗi mà không có event tiếp theo; WS vẫn là kênh cập nhật chính.
- Không cam kết exactly-once delivery ở transport. Cam kết: một bản ghi/message ID và UI hợp nhất không trùng; DB là nguồn phục hồi. Đối soát/reconnect có thể tải lại event đã thấy.

### 9.5. Đổi phòng và draft

- Một join hợp lệ tự rời phòng cũ ở server; không tạo khoảng membership kép. `room:leave` dành cho hành động rời phòng/thoát màn chat.
- Hủy HTTP request cũ bằng AbortController và đồng thời kiểm generation khi response về; abort đơn độc không đủ chống race.
- Draft text/editor state, ảnh đã upload và pending payload giữ riêng theo room trong memory tab. Khi đổi phòng, không mang ảnh/draft của phòng A sang B.
- Display name giữ trong memory tab; reload yêu cầu nhập lại. Không cho thay tên khi còn attempt Chưa xác nhận/Đang gửi để không làm retry lệch fingerprint. Muốn đổi tên sau đó phải join lại.
- Reload/tab đóng làm mất draft/pending chưa xác nhận; message đã commit vẫn có trong history. Đây là giới hạn được duyệt, phải ghi rõ trên hướng dẫn sử dụng.
- Đang upload khóa nút gửi, giữ editor cho phép soạn tiếp; upload thành công không thay thế text đang soạn. Khi bấm gửi, đóng băng payload và **khóa editor/chọn ảnh của phòng đó trong lúc attempt Đang gửi**, vẫn cho đổi phòng. Ack thành công chỉ xóa draft tương ứng; timeout/lỗi mở lại editor theo quy tắc attempt bên dưới. Không xóa draft của phòng hiện tại nếu ack thuộc phòng khác.
- Khi có attempt Chưa xác nhận, giữ bản draft đó và khóa tạo message mới từ chính draft cho đến retry nhận ack hoặc người dùng chọn bỏ attempt với cảnh báo có thể đã gửi. Không tự đổi UUID để thử lại.

## 10. Upload, storage và cleanup

### 10.1. Nhận và xử lý file

- POST multipart đúng một file part `image`, không text part, không metadata client, không field/file part dư. Request body tối đa **6.291.456 bytes (6 MiB)** gồm multipart overhead; file tối đa **5.242.880 bytes (5 MiB)**. Bằng ngưỡng được qua điều kiện bytes, vẫn phải đạt các điều kiện khác.
- Đếm bytes thực khi streaming, kể cả chunked/no Content-Length; không buffer toàn bộ multipart vào memory. File tạm ở thư mục staging ngoài public.
- Nhận xong multipart hợp lệ trước khi công bố UNATTACHED. Ngắt request/multipart lỗi/field dư phải dọn staging, không để ảnh hoàn chỉnh xuất hiện như thành công.
- MIME header, extension, tên file chỉ là dữ liệu không tin cậy. Signature + decoder xác nhận JPEG/PNG tĩnh; từ chối SVG/GIF/WebP đầu vào, animated/multipage, file hỏng và decompression bomb.
- Pixels ≤40.000.000 trước decode đầy đủ; tự xoay EXIF, giữ alpha, resize inside 1920×1920 không enlarge, encode WebP quality 80, bỏ metadata/GPS. Một output duy nhất; không giữ original hoặc variants.
- Server sinh imageId UUID và storageKey `images/<uuid>.webp`; tên gốc không đi vào đường dẫn và không được log như nội dung cần tin cậy.
- PUT object hoàn tất, đo/hash output, sau đó tạo DB Image UNATTACHED. Chỉ trả 201 sau cả hai bước thành công. DB create lỗi sau PUT thì cố xóa object; nếu kết quả commit không rõ, đọc lại DB theo ID trước khi xóa. Không xóa mù object có thể đã có row.
- Response upload lỗi giữ nguyên rich text/draft; thay ảnh chỉ khi upload mới thành công. Ảnh cũ bị bỏ trong draft để cleanup theo TTL; không cung cấp API xóa ảnh chưa dùng trong baseline.
- Preview trước khi gửi dùng object URL của file người dùng chọn; revoke khi thay ảnh/unmount. Media công khai chỉ phục vụ ảnh ATTACHED, không mở URL UNATTACHED để làm preview.

### 10.2. Kho và media

- Bucket riêng ví dụ `block12-chat`, private, không versioning cho baseline; chỉ backend có credential. Không public S3/Filer/Admin cho browser.
- SeaweedFS có volume/path dữ liệu bền vững, setup không xóa volume khi restart. A cung cấp phương án Windows native và/hoặc Docker đã thực sự kiểm chứng, khóa phiên bản thực dùng, không tuyên bố đã test cả hai nếu chỉ chạy một.
- GET/HEAD media tra DB Image ATTACHED và Message tham chiếu; trả MIME image/webp, Content-Length đúng, X-Content-Type-Options:nosniff và ETag SHA-256; Cache-Control public,max-age=31536000,immutable. URL không đổi nội dung.
- Image không tồn tại/UNATTACHED/DELETING →404, Cache-Control:no-store. Storage lỗi →503 no-store, object mất/hỏng đối chiếu metadata/hash →502 no-store. Không trả HTML placeholder dưới HTTP 200.
- Chưa hỗ trợ Range; không trả 206 giả. Media không cho truyền storageKey/path tùy ý. UUID/extension không hợp lệ không được chạm filesystem tùy ý.
- Khi media cần kiểm hash trước response, có thể stream S3 xuống file tạm, xác minh rồi phục vụ; dọn khi hoàn tất/ngắt request. Không phát một phần bytes rồi đổi thành response JSON lỗi.

### 10.3. Cleanup an toàn với attachment

- Worker chạy mỗi 10 phút và có lệnh `storage:cleanup` cùng logic. Ảnh UNATTACHED với createdAt ≤ now−24h đủ điều kiện dọn. Giờ theo UTC server/DB.
- Claim bằng transaction/conditional update UNATTACHED→DELETING. Claim ảnh để attach và claim để delete phải loại trừ nhau trên cùng hàng DB. Không xóa object trước khi thắng claim.
- DeleteObject idempotent; thành công mới xóa row DELETING. Storage lỗi giữ row, tăng attempts, đặt nextDeleteAt với backoff hữu hạn tối đa một giờ; lần sau tiếp tục. Không xóa Image ATTACHED/message.
- Object đã PUT nhưng thiếu row vì crash được tìm bằng quét prefix bucket riêng, có phân trang; chỉ dọn khi object cũ quá 24h và xác nhận lại không có Image tham chiếu. Key mới không bị quét xóa giữa upload.
- Staging tạm của request sống không bị cleanup xóa. A quy định thư mục/file marker request đang hoạt động; khi process khởi động lại chỉ dọn staging cũ không còn owner, không ảnh bền vững.
- Chỉ một cleanup worker/process; lệnh thủ công không chạy đồng thời worker nếu chưa có khóa phối hợp. CLI phải có dry-run thống kê trước khi chạy thật; test TTL dùng clock injection/fixture, không chờ 24 giờ.
- Không dùng local filesystem làm kho chính khi SeaweedFS lỗi. Log cleanup chỉ ID/key lỗi kỹ thuật đã lọc, không credential/body HTML.

## 11. Cấu hình, giới hạn vận hành và lệnh

| Biến | Ý nghĩa |
| --- | --- |
| DATABASE_URL | PostgreSQL riêng cho Block 12; chỉ server. |
| DIRECT_URL | Chỉ thêm nếu Prisma/provider thực sự cần cho migration. |
| APP_ORIGIN | Origin browser duy nhất được tin cậy, ví dụ http://localhost:5174 hoặc URL LAN; không wildcard. |
| HOST / PORT | Backend mặc định 127.0.0.1:3002 để tránh trùng Block 11. |
| NODE_ENV | development/production; production cùng origin qua HTTPS/WSS. |
| S3_ENDPOINT / S3_REGION | Gateway SeaweedFS, region cấu hình rõ. |
| S3_BUCKET | Bucket riêng Block 12. |
| S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY | Server-only; chỉ giá trị mẫu trong .env.example. |
| S3_FORCE_PATH_STYLE | true cho cấu hình SeaweedFS baseline. |
| UPLOAD_TMP_DIR | Staging và file media tạm; không public, không nằm trong source được commit. |

- Web dev localhost:5174, strictPort; proxy đến backend:3002. `dev:lan` listen 0.0.0.0:5174; backend/SeaweedFS vẫn loopback. WS phải đi qua Vite proxy, không hard-code browser nối localhost:3002 trên máy khác.
- APP_ORIGIN khớp origin đang mở; không trộn localhost/127.0.0.1/LAN. Đổi IP phải cập nhật cấu hình và restart. Không tự sửa firewall hệ thống như một phần chạy npm; hướng dẫn LAN ghi bước cấu hình cần thiết.
- HTTP upload kiểm Origin tương tự WS; chỉ nhận browser origin đúng. POST upload giới hạn 30 request/IP/giờ, tối đa hai pipeline ảnh đồng thời/process, hàng chờ tối đa bốn request, quá trả 503 SERVER_BUSY; giải phóng semaphore trong mọi nhánh lỗi/ngắt.
- Backend JSON HTTP nếu có tối đa 16 KiB. Thiết lập timeout S3/request hữu hạn, error handler thống nhất; shutdown dừng Upgrade, đóng socket 1012, dừng worker và đóng DB sau tác vụ đang xử lý có timeout.
- Không yêu cầu SESSION_SECRET, SMTP, TURNSTILE hoặc token auth. Không commit .env, credential, object dump, staging, node_modules, dist, log chứa dữ liệu nhạy cảm.

Các lệnh dưới đây là **deliverable phải triển khai**, không phải tuyên bố hiện đã có:

| Nơi chạy | Lệnh tối thiểu |
| --- | --- |
| api | `npm ci`, `npm run db:generate`, `npm run db:migrate`, `npm run db:seed` |
| api | `npm run dev`, `npm run build`, `npm start`, `npm test` |
| api | `npm run storage:check`, `npm run storage:cleanup -- --dry-run`, `npm run storage:cleanup` |
| api | `npm run test:live` đối chiếu PostgreSQL/SeaweedFS thật |
| web | `npm ci`, `npm run dev`, `npm run dev:lan`, `npm run build` |
| web | `npm run test:e2e`, `npm run test:e2e:live` |

Production Express phục vụ web/dist, /api, /media, /ws cùng origin; reload `/rooms/chung` hoặc `/rooms/web` phải hoạt động. Trang nhập tên ở `/`; chưa có tên trong memory thì deep link yêu cầu nhập tên trước khi join. SPA fallback không nuốt API/media 404 hoặc WS path.

## 12. Phân công A/B/C và interface nội bộ

Tên thật: **A: __________; B: __________; C: __________**. Để trống tên không làm thay đổi trách nhiệm.

| Người | Trách nhiệm và file sở hữu | Không tự ý sửa |
| --- | --- | --- |
| A — DB, message service và ảnh | prisma/**, repositories/**, services/**, images/**, storage/**, infra/seaweedfs/**; storage/cleanup scripts và tests tương ứng. Transaction/idempotency/history, image pipeline/media handler/cleanup. | app/server, realtime, contracts và package backend do B giữ; web của C. |
| B — HTTP/WS, content và backend integration | contracts/**; app/server/config/routes/realtime/content; backend package/lock/tsconfig/env; rate-limit/error handling/runner, protocol tests. | Schema/service/storage của A; web của C. |
| C — React và browser verification | web/**; README hướng dẫn chung; docs/DEMO.md, tổng hợp evidence/AGENT_USAGE. | Không tự đổi schema/API/WS/limits để khớp UI. |

- A/B cung cấp nội dung hướng dẫn và bằng chứng phần mình để C tổng hợp; C không chịu mọi test thay A/B. Mỗi người viết docs/handoffs/<vai trò>.md.
- B là người giữ DTO chung và tích hợp backend package. A cần dependency/script thì gửi yêu cầu B cập nhật, tránh hai lockfile backend xung đột.
- C sở hữu dependency/lockfile frontend; B/C cùng kiểm tra module contracts và Vite WS proxy ở skeleton.
- Cấu trúc interface sau là mô tả hợp đồng; B đặt type executable trong contracts/server boundary phù hợp trước khi chia nhánh:

```ts
// B → A: đầu vào đã được B validate/sanitize; không có raw HTML.
type PreparedMessage = {
  roomId: 'chung' | 'web'; clientMessageId: string;
  displayName: string; content: Content;
  imageId: string | null; requestHash: string;
};
saveMessage(input: PreparedMessage): Promise<{
  message: MessageDto; replayed: boolean;
}>;
getHistory(input: {
  roomId: string;
  mode: 'recent' | 'older' | 'after';
  beforeSeq?: Seq; afterSeq?: Seq; throughSeq?: Seq;
}): Promise<HistoryData>;
listRooms(): Promise<RoomDto[]>;

// A cung cấp handler/service upload và media; B mount và đặt Origin/rate limit.
createImageUploadHandler(): RequestHandler;
createImageMediaHandler(): RequestHandler; // GET/HEAD theo params.imageId
cleanupImages(input: { dryRun: boolean }): Promise<CleanupReport>;

// B sở hữu membership và chỉ gọi saveMessage sau guard.
prepareMessage(payload: unknown, membership: {
  roomId: string; displayName: string;
}): PreparedMessage;
```

- A trả typed domain errors theo registry B, không parse text lỗi SQL ở route.
- B không broadcast trong transaction A. A không import socket/hub. Chỉ `saveMessage` trả thành công committed mới được B ack/broadcast; replay chỉ ack.
- Handler upload A chịu ownership staging/object compensation. B mount, limiter/Origin trước parser; không được B và A cùng parse một request body.
- Handler media A chịu lookup/stream/hash/tmp cleanup; B không tự tạo URL S3. A và B thống nhất Express param route tại skeleton.
- PreparedMessage không thể bị gọi trực tiếp từ HTTP/WS raw payload bỏ qua sanitizer; B test đường đi thực, A test invariants DB.

### 12.1. Trình tự triển khai và điểm ghép

1. **M0 — Dựng nền chung:** B tạo contracts/server/routes rỗng + dependency table; A xác nhận schema/service types; C tạo web/Quill/proxy. Ghi commit chung, phiên bản và module boundary. Không chia nhánh với ba DTO khác nhau.
2. **M1 — Backend tối thiểu:** A migration/seed/history/saveMessage; B join/send/ack/broadcast. Kiểm tra hai client thật, một phòng, unique ID và DB lỗi trước khi thêm ảnh.
3. **M2 — Làm song song trên baseline chung:** A image/storage/cleanup; B sanitizer/connection errors/reconnect hỗ trợ/limits; C room UI/editor/draft/history/retry theo contract. Mock của C chỉ phục vụ phát triển/test có nhãn.
4. **M3 — Ghép HTTP/WS/ảnh:** B mount handler A; C thay mock bằng API thật, kiểm join trước history và upload→send. Không dùng fallback demo trong production.
5. **M4 — Fault và race:** retry đồng thời, mất ack, commit-before-broadcast, gap >50, switch stale response, image claim/cleanup race.
6. **M5 — Nghiệm thu thật:** DB/SeaweedFS, nhiều browser/tab và LAN, restart, đối chiếu, video/bug report; cập nhật tình trạng từng E, không tự đánh dấu tất cả đạt vì build xanh.

Branch đề xuất `codex/block12-a`, `codex/block12-b`, `codex/block12-c`. Không reset/seed phá DB dùng chung để giải quyết lỗi tích hợp. Nếu thay DTO/schema, cập nhật contract trước và thông báo hai người còn lại.

## 13. Ma trận nghiệm thu và bằng chứng

Mặc định mọi mục **CHƯA KIỂM CHỨNG**. Khi thực hiện, ghi PASS/FAIL/NOT TESTED, ngày, commit, môi trường, người chạy và link bằng chứng. Evidence block trước không thay thế bằng chứng Block 12. Mỗi test dùng fixtures/DB test cô lập; không thêm endpoint gây lỗi công khai trong app thật.

| Mã | R | Tình huống/kết quả cần đạt | Chủ trì | Bằng chứng tối thiểu |
| --- | --- | --- | --- | --- |
| E01 | R01 | DB mới migrate/seed có hai room; seed lại không mất tin/counter. | A | SQL trước/sau + command output. |
| E02 | R02–03 | Ba tab: A/B Chung, C Web; A gửi chỉ A/B nhận frame message:new; C không nhận payload phòng Chung kể cả mở Network. | B+C | Video WS frames và UI. |
| E03 | R03 | Gửi trước join, roomId giả, name lệch; không có row/event; join invalid không phá membership cũ. | B | WS client trực tiếp + SQL. |
| E04 | R04 | DB insert lỗi: không ack thành công, không broadcast; draft còn và UI báo lỗi. | A+B+C | Fault test, WS frames, SQL/UI. |
| E05 | R04 | Gửi lặp cùng UUID tuần tự/đồng thời/reconnect: một row/seq; replay ack cùng message.id; payload khác trả conflict. | A+B | Test real DB + truy vấn count. |
| E06 | R04–05 | Drop ack sau commit; UI Chưa xác nhận; retry giữ UUID/ảnh và nhận row cũ, không upload/gắn ảnh lần hai. | B+C | Fault harness + Network/DB/UI. |
| E07 | R05 | Hai connection gửi đồng thời, broadcast có thể đảo; mọi tab và reload cùng thứ tự seq, không dựa giờ client. | A+B+C | SQL ordered + browser assertions. |
| E08 | R03–05 | Đổi phòng ≥5 lần, response history cũ về chậm; không trộn phòng/duplicate listener; disconnect dọn membership. | B+C | Controlled delay + WS frames. |
| E09 | R05 | Offline trong lúc các tab khác gửi ≥120 tin (chia connection/thời gian đúng limiter); reconnect tải ≥3 trang catch-up, không mất/lặp; event đến giữa các trang không làm cursor nhảy. | B+C | HTTP query/cursors + count/seq UI–DB. |
| E10 | R05 | Receive seq cao trước gap, ack trước event, event trước ack, older response có watermark mới: cursor chỉ tiến qua khoảng đủ. | B+C | Reducer/protocol test có giá trị cursor cụ thể. |
| E11 | R06–07 | Paragraph/bold/italic/ul/ol/link còn đúng sau lưu/reload/restart; DB chỉ format html v1 canonical. | B+C | DOM, SQL body, ảnh UI. |
| E12 | R07 | Gửi raw WS script/onerror/javascript:/iframe/style/data URL, heading và key dư; không thực thi, DB/event không chứa phần nguy hiểm. | B+C | Payload, SQL, DOM/Network, browser assertion. |
| E13 | R06–09 | Text-only, image-only, empty/whitespace/NBSP/zero-width; body bytes đúng 10 KiB và vượt, frame 16 KiB và vượt. | B | Fixtures byte count + errors. |
| E14 | R08 | JPEG/PNG hợp lệ, EXIF xoay, alpha; WebP ≤1920, không upscale, q80, GPS/metadata loại bỏ; original không được lưu bền. | A | Trước/sau, decoder/metadata report + object listing. |
| E15 | R08 | Text đổi đuôi, MIME giả, ảnh hỏng, SVG/GIF/WebP input, animation, >40M pixels; không tạo ảnh có thể dùng. | A | Upload HTTP + DB/storage/staging checks. |
| E16 | R08 | File 5 MiB và +1; multipart 6 MiB và +1; chunked/no Content-Length; field/file dư, ngắt upload. | A | Boundary fixtures + HTTP status + cleanup. |
| E17 | R09 | Upload lỗi/mất mạng, editor còn draft; đổi phòng giữ draft riêng; upload thành công không xóa text mới. | C | Browser tests/video. |
| E18 | R08 | Hai tin khác nhau claim cùng ảnh; chỉ một commit. Retry tin cũ có ảnh trả replay dù ảnh ATTACHED. | A+B | Concurrent transaction test + SQL. |
| E19 | R08 | Cleanup tranh chấp attach; không xóa ảnh tin đã commit. TTL/dry-run/retry storage lỗi, orphan object cũ và staging cũ được dọn. | A | Clock/fault tests + DB/S3 before/after. |
| E20 | R01 | Restart Express và SeaweedFS giữ storage path/volume; reload còn lịch sử và ảnh, không seed/upload lại. | A+C | Video + SQL/GET/hash trước/sau. |
| E21 | R08 | Media attached GET/HEAD đúng MIME/length/hash; unattached/DELETING/UUID giả không public; storage outage/hỏng không trả 200. | A+B | HTTP headers/status + S3 checks. |
| E22 | R05 | Commit thành công nhưng broadcast bị ngắt; reconnect hoặc đối soát 15 giây phục hồi tin cuối, không trùng. | B+C | Fault harness + HTTP/WS/UI. |
| E23 | R03–05 | Origin sai, binary/oversize, heartbeat chết, queue/backpressure/limiter: đóng/lỗi đúng, không leak room hoặc crash process. | B | WS integration tests/log đã lọc. |
| E24 | R02 | Desktop/mobile, keyboard, label/error/loading; scroll không giật khi người dùng đang đọc tin cũ, có báo tin mới. | C | Browser screenshots/assertions. |
| E25 | R01–11 | npm ci/build/test; production deep link, /api 404, localhost và LAN WS hoạt động; không secret/mock fallback. | A+B+C | Báo cáo lệnh và live smoke. |
| E26 | R10–11 | Source + README + kiến trúc + contract + giới hạn + agent log + video Network + đối chiếu DB/storage + ≥1 bug report thật. | C tổng hợp | docs/DEMO.md và evidence index. |

Kiểm thử tự động: backend `tsx --test`/Supertest và client `ws`; frontend Playwright. Stub/fault injection để tái hiện lỗi phải tách rõ với live PostgreSQL/SeaweedFS. Cần ít nhất một lần kiểm thử độc lập thủ công trên trình duyệt bởi nhóm theo đề; không ghi người thật đã kiểm tra nếu chưa có xác nhận.

E16: fixture đúng ngưỡng file/pixels phải là file hợp lệ để chứng minh không bị từ chối vì điều kiện đó. Giới hạn toàn multipart có thể được kiểm ở transport riêng vì với duy nhất file ≤5 MiB, body 6 MiB thường cần padding/overhead không hợp lệ về cấu trúc; báo cáo phân biệt rõ kiểm tra bytes và kiểm tra request hợp lệ.

## 14. UX tối thiểu

- Màn nhập tên có label/validation; sidebar hai phòng; header tên phòng/trạng thái connection; message list; composer toolbar; chọn một ảnh/preview; nút Gửi; nút Tải tin cũ.
- Message có tên, giờ server đã format, rich content, ảnh với width/height và alt cố định có nghĩa như “Ảnh đính kèm tin nhắn của …” (name được escape).
- Giữ scroll khi prepend lịch sử cũ. Chỉ tự cuộn khi đang gần cuối hoặc chính người dùng vừa gửi; nếu đang đọc phía trên, hiện nút báo tin mới.
- Trạng thái Connecting/Joining/Syncing/Connected/Offline và upload/sending/error rõ ràng. Connection mở nhưng chưa sync không hiển thị như sẵn sàng gửi.
- Toolbar/nút có accessible name, focus rõ, thao tác bàn phím được. Enter tạo đoạn mới; **Ctrl+Enter hoặc Cmd+Enter gửi**, đồng thời có nút Gửi. Không gửi khi đang IME composition.
- Không tự thêm thông báo người online/đang gõ hoặc danh tính đã xác thực.

## 15. Tài liệu nộp, bug report và giới hạn

### 15.1. Bộ tài liệu bắt buộc

README có: phạm vi, kiến trúc ngắn, phiên bản/Node, phần tái sử dụng, setup DB/kho, cấu hình mẫu, migration/seed, chạy dev/production/LAN, test, cleanup, cách xem evidence, lỗi thường gặp và giới hạn. Contract này là đặc tả chi tiết; không cần chép nguyên toàn bộ vào README.

`docs/AGENT_USAGE.md`: ngày, vai trò/người thực hiện, agent/tool nếu có, file/phần agent sinh, phần nhóm đã tự đọc/sửa, test và người kiểm tra. Không ghi “đã tự rà soát toàn bộ” nếu chỉ chạy test. Không đưa prompt chứa credential vào báo cáo.

`docs/bugs/BUG-001.md` trở đi: tiêu đề, môi trường/commit, bước tái hiện, expected/actual, bằng chứng, mức ảnh hưởng, nguyên nhân nếu xác định, thay đổi sửa và cách retest. **Không bịa lỗi, không cố tình thêm lỗi để tạo bug report.** Test case dự kiến chưa phát hiện lỗi không được gọi là bug thực tế.

Handoff A/B/C: phạm vi đã làm, file/commit, cách chạy, interface, test thực chạy, evidence, phần chưa đạt/chưa test và điều kiện tích hợp. Không ghi secret.

### 15.2. Kịch bản video bắt buộc

1. Mở ba tab với Network Fetch/XHR và WS; hai tab cùng phòng, một tab khác phòng.
2. Gửi rich text/ảnh; thấy upload HTTP, frame message, ack, room isolation và UI.
3. Đối chiếu message.id/clientMessageId/seq/imageId với DB và WebP thật trong bucket.
4. Reload vẫn còn nội dung; đổi phòng không trộn lịch sử.
5. Ngắt một tab, gửi tin từ tab khác, nối lại và chứng minh catch-up không trùng/mất. Bộ test riêng E09 chứng minh >50 tin nếu video rút gọn.
6. Retry mất ack, payload mã độc/file giả và bug report nhóm phát hiện.
7. Restart backend và SeaweedFS có dữ liệu đã lưu, mở lại lịch sử/ảnh; không dùng seed tái tạo dữ liệu để thay bằng chứng bền vững.

Che credential, cookie/token không liên quan và chuỗi kết nối trong video/SQL/log; giữ ID kỹ thuật cần để đối chiếu. Evidence index ghi đường dẫn/video timestamp phù hợp.

### 15.3. Giới hạn phải công khai

- Display name không xác thực, trùng/giả mạo được; phòng/lịch sử công khai. Không được giới thiệu sản phẩm như chat riêng an toàn.
- Không xác định chủ upload; imageId ngẫu nhiên khó đoán giảm khả năng chiếm ảnh chưa gắn nhưng không chứng minh ownership. Ai biết imageId hợp lệ có thể thử claim. Không trả danh sách ảnh UNATTACHED hoặc key kho cho browser.
- Draft/pending ở memory tab mất khi reload/đóng tab; message đã commit vẫn còn DB. Không có offline persistent outbox.
- Một application instance, membership/rate limiter trong memory; không giải quyết distributed delivery, failover hoặc abuse production.
- Transport có thể giao trùng/mất event; idempotency DB + merge + history/catch-up/đối soát đảm bảo phục hồi trong phạm vi đã kiểm thử, không tuyên bố exactly-once network delivery.
- Không lưu HTML gốc; phần bị sanitizer loại không thể khôi phục khi allowlist mở rộng. Message format/version cũ cần migration/renderer rõ ràng nếu thay sau này.
- DB và object storage không có distributed transaction; compensation/cleanup giảm và xử lý dữ liệu mồ côi. Phải báo sự cố chưa dọn xong, không coi có worker là đã chứng minh hết mọi lỗi.
- Upload không có auth; limiter theo IP/connection có giới hạn, nhất là NAT/reconnect. Không tuyên bố đây là hệ thống sẵn sàng public internet ở quy mô lớn.
- Kết quả mock không chứng minh lưu bền vững; kết quả local không chứng minh Docker/HTTPS/cloud/multi-instance nếu chưa chạy môi trường đó.

## 16. Điều kiện hoàn thành và quản lý thay đổi

Block 12 chỉ được ghi “hoàn thành nghiệm thu” khi R01–R11 có bằng chứng tương ứng, các E bắt buộc đã chạy và lỗi ảnh hưởng yêu cầu đã sửa/retest. Mục chưa kiểm tra phải ghi NOT TESTED và lý do; không ký đạt toàn bộ dựa trên số lượng test hoặc lời agent.

Quyết định đã duyệt không để thành TODO lựa chọn công nghệ. Những thông tin còn cần điền trong quá trình làm chỉ gồm tên thật A/B/C, SHA snapshot nền, patch dependency/SeaweedFS và môi trường thực kiểm chứng, credential riêng từng máy, kết quả test/evidence/bug thực tế. Đây là dữ liệu triển khai, không mở lại D01–D18.

Mọi đề nghị mở rộng đăng nhập, chia mảnh, đổi editor/format, thêm phòng động, đổi DB hoặc nhiều instance cần ghi phần thay đổi, lý do, ảnh hưởng DTO/schema/phân công/nghiệm thu và được nhóm/người dùng thống nhất trước khi áp dụng. Không sửa contract sau cùng chỉ để hợp thức hóa code đi lệch thiết kế.

### Nhật ký quyết định

| Ngày | Nội dung | Trạng thái |
| --- | --- | --- |
| 04/12/2026 | Người dùng đồng ý toàn bộ đề xuất D01–D18, gồm SeaweedFS nguyên object, Quill + HTML sanitize và ba vai trò đều lập trình. | APPROVED |
| 04/12/2026 | Viết contract chi tiết: schema/seq transaction, HTTP/WS, catch-up watermark, ảnh/cleanup, interface và ma trận E01–E26. | Đặc tả triển khai theo baseline đã duyệt; chưa có kết quả chạy ứng dụng. |

## Bổ sung đã duyệt — màu connection và giao diện chat (04/12/2026)

Theo yêu cầu người dùng: màu avatar/tên tính cố định từ connectionId do server cấp, không random theo từng tin hoặc theo vị trí DOM. Cùng connection giữ màu qua nhiều tin; reconnect tạo connection mới có thể đổi màu. Bổ sung `connectionId?: string` vào MessageDto, chỉ do B gắn sau commit; client không gửi field này trong message:send, không dùng như identity/quyền người dùng.

Đây là metadata hiển thị tạm thời, không đổi schema/migration A. B giữ map message.id → connectionId của lượt commit gốc trong memory process, tối đa 10.000 tin gần nhất; ack/event/history dùng cùng map. Replay không gán lại tác giả theo connection retry. Restart/cache eviction làm mất metadata; tin không rõ connection dùng màu trung tính và không gom theo tên. C giữ metadata đã biết khi history trả thiếu nó; dữ liệu nghiệp vụ canonical vẫn phải bất biến.

Gom tin canonical liền seq, cùng phòng/connection/tên, cách nhau không quá 5 phút. Chỉ tin đầu nhóm hiện avatar/tên, từng tin vẫn giữ thời gian/nội dung/ảnh/trạng thái. Không gom attempt chưa xác nhận hoặc hai connection trùng tên. Màu có thể trùng trong bảng màu giới hạn; tên vẫn hiển thị ở đầu nhóm.

Bỏ mũi tên trang trí trên “Gửi tin” và “Vào phòng chat”; bỏ hai câu hướng dẫn composer và giải thích dưới form tên theo yêu cầu. Phím tắt, validation/error upload và tài liệu giới hạn vẫn hoạt động. Không thêm tài khoản, senderId bền vững hoặc sessionStorage.
