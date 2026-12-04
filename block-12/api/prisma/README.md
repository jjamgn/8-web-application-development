# Database Block 12 — bàn giao A

Schema riêng gồm Room, Message, Image và enum ImageStatus. Không có dữ liệu/tài khoản của block trước. Migration có CHECK ở PostgreSQL ngoài validation của B: seq/counter, bytes/dimensions, format/version, hash, storage key, trạng thái ảnh và giới hạn UTF-8 body.

Sau khi B tích hợp package backend, chạy tại `api/` với `DATABASE_URL` riêng trong `.env`:

```powershell
npm run db:generate
npm run db:migrate
npm run db:seed
```

Script B cần mount:

```json
{
  "db:generate": "prisma generate",
  "db:migrate": "prisma migrate deploy",
  "db:seed": "node --import dotenv/config --import tsx prisma/run-seed.mts"
}
```

Seed chỉ upsert tên hai phòng `chung`/`web`; không reset `lastSeq`, xóa message hoặc reset database. `prisma migrate reset` không phải bước setup/update. PostgreSQL URL mẫu: `postgresql://block12:CHANGE_ME@127.0.0.1:5432/block12_chat?schema=public&connection_limit=5`. Chỉ là mẫu; không dùng credential block cũ. Cleanup cần pool ít nhất **hai connection** vì một connection giữ advisory lock và connection khác commit từng claim.

`createMessageServices(db)` trong `src/repositories/chat-repository.ts` cung cấp `listRooms`, `saveMessage`, `getHistory`. B chịu validation/sanitizer/requestHash trước service; A không nhận request WS thô. Counter cấp bằng row lock Room trong transaction ReadCommitted; lịch sử dùng RepeatableRead. UUID unique toàn DB là lớp chống trùng cuối cùng, bao gồm race giữa hai phòng. Không có broadcast/ack bên trong module A.

Giới hạn snapshot: baseline không xóa message; cursor seq chuẩn, không âm, tối đa signed PostgreSQL BIGINT. DTO dùng chuỗi thập phân, không ép Number. Unique `(roomId, seq)` đồng thời là index cho history, không tạo thêm index trùng.

Kiểm thử độc lập khi chưa có skeleton B: [hướng dẫn kiểm thử A](../tests/role-a/README.md).
