# SeaweedFS Block 12 — nguyên object WebP

Phiên bản khóa **4.55**. Bucket Block 12 riêng/private, chưa bật versioning; không dùng bucket/credential/data directory của Block 11. Mỗi ảnh đúng một `images/<uuid>.webp`, không chia chunk, không lưu bản gốc/variants và không fallback local. Browser chỉ gọi media qua API.

Nguồn binary: [release 4.55](https://github.com/seaweedfs/seaweedfs/releases/tag/4.55). Tham khảo [weed mini](https://github.com/seaweedfs/seaweedfs/wiki/Quick-Start-with-weed-mini). Bản native tải cho kiểm thử có build `a98c9e27185cf1003eca095761a39973c60734db`; SHA-256 ZIP Windows amd64: `12dac2e97997aafb423e9cca3e4d6c9420eacac0291470c7a8b720b6c621f3f2`.

## Windows native

Từ thư mục này, copy `.env.example` thành `.env`, điền credential mới và bucket `block12-chat`. Không commit `.env`.

```powershell
.\start-native.ps1 -WeedExe 'C:/tools/seaweedfs-4.55/weed.exe'
```

Script dùng `block-12/.runtime/seaweedfs` mặc định, giữ dữ liệu qua restart, bind loopback và yêu cầu đúng binary 4.55. Có thể chỉ định `-DataDirectory` là thư mục Block 12 bền vững khác. Lần đầu tạo kho mới; các lần sau phải giữ **cùng path và credential**, không đổi sang data block cũ hoặc thư mục rỗng để làm bằng chứng restart. Dừng Ctrl+C rồi chạy lại cùng lệnh. S3 mặc định 8333; có tham số S3Port/MasterPort/VolumePort/FilerPort nếu cần tránh trùng dịch vụ khác.

API do B cấu hình: `S3_ENDPOINT=http://127.0.0.1:8333`, `S3_REGION=us-east-1`, `S3_FORCE_PATH_STYLE=true`, cùng bucket/key/secret với infra. `UPLOAD_TMP_DIR` là đường dẫn tuyệt đối/private ngoài public, không phải kho bền vững.

Native đã được kiểm chứng qua harness A với cổng test riêng; xem [evidence A](../../docs/evidence/A.md). Không khẳng định đã chạy thủ công script này hoặc LAN của sản phẩm nếu chỉ chạy fixture.

## Docker — cấu hình cung cấp, chưa kiểm chứng runtime

```powershell
docker compose up -d
docker compose stop
docker compose start
```

Compose pin `chrislusf/seaweedfs:4.55`, chỉ publish S3 ở loopback và giữ named volume `block12-storage_seaweed-data`. Không dùng `down -v` hoặc xóa volume khi restart. Docker daemon trên máy kiểm chứng chưa chạy, nên đường Docker **NOT TESTED**. Volume Docker và path native là hai kho riêng; không tự đổi giữa chúng khi đã có dữ liệu.

## Probe và cleanup

B cần mount scripts A thành `storage:check` và `storage:cleanup` (chi tiết trong handoff). Probe kiểm bucket/versioning, PUT/GET/hash WebP thật, anonymous access bị từ chối, rồi DeleteObject; probe không chỉ kiểm cổng mở. Cleanup có dry-run, dùng cùng advisory lock với worker, không chạy hai lần đồng thời. Không thêm cron thứ hai dùng logic xóa khác.

Cleanup mỗi 10 phút do B gọi `startCleanupWorker`; ảnh UNATTACHED hết 24h được claim DELETING **và commit trước** DeleteObject. Delete lỗi giữ row/backoff tối đa một giờ; không xóa ảnh đã gắn. Orphan scan có phân trang/prefix/TTL và recheck DB. Staging dùng marker PID, chỉ dọn thư mục cũ không có owner sống; PID reuse được giữ bảo thủ thay vì xóa nhầm. Khởi động lại có thể gọi dry-run/cleanup để dọn staging cũ; không xóa cả root staging.

Sao lưu DB cùng toàn bộ data directory/volume trong cửa sổ dừng ghi; phục hồi thử vào môi trường cô lập. Không chỉ sao lưu file WebP mà bỏ metadata SeaweedFS. Credential không nằm trong source, frontend hoặc evidence.
