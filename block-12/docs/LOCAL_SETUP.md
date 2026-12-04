# Chạy thật Block 12 trên máy này — 04/12/2026

Đã cấu hình API tại `api/.env` và SeaweedFS tại `infra/seaweedfs/.env`, cả hai được Git ignore. Không copy credential vào tài liệu, frontend hoặc Git. Database là Supabase project Block 12 do người dùng cung cấp, kết nối Session pooler 5432 qua TLS; password được percent-encode. Không cần Supabase anon/service-role key hoặc API key của editor.

## Địa chỉ hiện tại

- Giao diện: http://localhost:5174
- API: http://127.0.0.1:3002; browser gọi qua proxy frontend.
- SeaweedFS S3: http://127.0.0.1:18333, bucket private `block12-chat`; credential mới riêng trong hai file .env. Cổng riêng tránh ảnh hưởng Block 11.
- Kho bền vững: `block-12/.runtime/seaweedfs`. Staging: `block-12/.runtime/staging`, không phải kho ảnh.
- Log chạy local: `block-12/.runtime/logs/`; PID process khởi động ở `block-12/.runtime/live-processes.json`. File PID là snapshot, phải kiểm tra process thực trước khi dừng để tránh PID được tái sử dụng.

## Kết quả chạy thực tế

Đã kết nối DB và xác nhận public schema trống trước khi áp dụng migration `202612040001_chat`. Seed idempotent tạo hai phòng Chung/Web. Đã generate Prisma 6.12.0, build backend/frontend và khởi động native SeaweedFS 4.55 + API + Vite.

Storage probe: PUT/GET/WebP/hash đạt, anonymous HTTP 403, đã xóa object probe. API live test đạt 1/1 với DB/kho thật: upload, unattached 404, transaction lưu, concurrent retry cùng UUID, ack/event, history, media GET/HEAD/hash. Browser live Chrome hai tab đạt 1/1 qua frontend 5174, không mock. Sau smoke có 2 tin và 1 ảnh mẫu trong DB (các số thay đổi khi người dùng chat).

Đây là smoke local thật, chưa phải kiểm chứng toàn bộ E01–E26. Chưa chạy LAN/HTTPS, chưa quay video hoặc xác nhận kiểm thử thủ công độc lập trong lượt này. Bằng chứng fixture/restart trước đó trong báo cáo A không thay cho restart riêng của Supabase này.

## Khởi động lại khi đã tắt các process hiện tại

Chạy từ root repository, ba terminal riêng:

```powershell
# Terminal 1: giữ đúng data path, ports và credential đã cấu hình.
./block-12/infra/seaweedfs/start-native.ps1 `
  -WeedExe './.block11-review/.runtime-tools/seaweedfs/weed.exe' `
  -S3Port 18333 -MasterPort 19333 -VolumePort 19340 -FilerPort 18888
```

Binary dùng lại là SeaweedFS 4.55, nhưng **data path/bucket/credential đều riêng Block 12**. Nếu di chuyển binary, truyền `-WeedExe` mới; không trỏ data sang kho Block 11.

```powershell
# Terminal 2
cd block-12/api
npm start
```

```powershell
# Terminal 3
cd block-12/web
npm run dev
```

Không mở thêm process trên cổng đang được dùng. Khi sửa source: build lại API/web; khởi động lại API để nhận .env/code build mới. Không chạy lại migration/seed để thay thế thao tác restart hoặc dùng migrate reset.

Lần cài trên máy mới: npm ci ở API/web; api: npm run db:generate, npm run db:migrate, npm run db:seed, npm run storage:check; build cả hai trước khi npm start. Cần credential riêng do chủ project cung cấp. Không ghi password thực vào README.

## Sửa lỗi lúc chạy

[BUG-007](bugs/BUG-007.md): launcher native dùng regex không nhận chữ số trong tên biến nên bỏ qua S3_BUCKET/S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY. Đã sửa parser để đọc đúng; launcher và probe thật đã chạy thành công.
