# Cài bản dùng thử Haven trên máy cá nhân

Gói này dành cho Docker Desktop/Linux containers hoặc Docker Engine + Compose
2.24.4 trở lên, máy x86-64 (amd64). Không cần Node/npm để chạy image đã phát hành.
Nên cấp Docker 8–12 GB RAM và đủ dung lượng cho image, database, tệp và ClamAV.
Lần đầu vẫn cần tải image và dữ liệu antivirus; đây không phải ứng dụng một container.

## Windows / PowerShell

```powershell
git clone https://github.com/VanNamdigital/Haven.git
cd Haven
powershell -ExecutionPolicy Bypass -File scripts/trial.ps1
```

## Linux / macOS x86-64

```sh
git clone https://github.com/VanNamdigital/Haven.git
cd Haven
sh scripts/trial.sh
```

Script tạo `infrastructure/.env.trial` nếu chưa có, kéo image rồi chạy
`up --no-build --wait`. Các lần chạy sau giữ cấu hình và volume hiện có.
Các cổng chỉ bind loopback; không cần tài khoản Cloudflare hay Docker registry
cho các image public. Chỉ mở trình duyệt khi script báo sẵn sàng.

- Ứng dụng: <http://localhost:5180>
- Tài khoản local: `smoke@example.test`, mật khẩu `admin`.
- API: <http://localhost:3000/docs>; readiness: <http://localhost:3000/health/ready>
- Keycloak: <http://localhost:8080>, quản trị local `admin` / `admin`.
- Email thử: <http://localhost:8025>, chỉ giữ thư trong máy.

Đây là tài khoản cho bản cài riêng trên localhost. Chọn dữ liệu giả để đánh giá.
Cấu hình phát triển có các mật khẩu thử; dùng hướng dẫn production riêng nếu
triển khai cho nhiều người qua mạng. Không công khai bản trial bằng tunnel.

## Dùng thử CDE nhiều bên

1. Tạo workspace dự án, chọn **ISO 19650** hoặc **TCVN 14177**, phiên bản **2.1.0**.
2. Mời các tài khoản riêng: người tạo lập, người kiểm tra của nhóm, đại diện bên
   chủ trì và đại diện bên giao nhiệm vụ. Cấp quyền theo trách nhiệm.
3. Trong **Kế hoạch giao nộp & bàn giao thông tin**, đăng ký tổ chức. Chọn
   trách nhiệm: bên giao nhiệm vụ, bên được giao nhiệm vụ chủ trì, hoặc bên được
   giao nhiệm vụ. Đây là trách nhiệm theo phân công dự án, không suy ra tự động
   chỉ từ nhãn “nhà thầu”, “tư vấn” hoặc “chủ đầu tư”.
4. Tạo nhóm của từng tổ chức; phân công thành viên. Đặt ít nhất một người có quyền
   manager/owner vào mỗi bước duyệt cần dùng. Người tạo không tự duyệt hồ sơ của mình.
5. Thiết lập yêu cầu thông tin/tiêu chí, TIDP/MIDP, mã/tên và hồ sơ mẫu. Làm theo
   hướng dẫn flow trong màn hình và [hướng dẫn chi tiết](CDE_MVP_GUIDE.md).

WIP của v2.1 giới hạn cho tác giả, nhóm tạo lập và owner/workspace admin.
Một thành viên của tổ chức khác không có quyền xem WIP chỉ vì cùng tham gia dự án.
Sau chia sẻ, quyền workspace/ACL tiếp tục quyết định việc xem/tải.
Thành viên nhóm không tự có thêm quyền truy cập hoặc quyền duyệt.

Đổi ngôn ngữ trong hồ sơ cá nhân để thử Việt/Anh/Nga/Trung. Tên tổ chức, tên người,
nội dung yêu cầu và các giá trị mã do người dùng nhập được giữ nguyên.

## Vận hành bản thử

Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/trial.ps1 status
powershell -ExecutionPolicy Bypass -File scripts/trial.ps1 logs
powershell -ExecutionPolicy Bypass -File scripts/trial.ps1 stop
```

Linux/macOS dùng `sh scripts/trial.sh status`, `logs`, `stop` tương ứng.
`stop` giữ toàn bộ dữ liệu. Không chạy `down --volumes` khi muốn giữ dự án.

Trước khi cập nhật, sao lưu PostgreSQL và dữ liệu MinIO. Sau đó `git pull --ff-only`
và chạy `scripts/trial.ps1 update` hoặc `sh scripts/trial.sh update`.
Migration tự chạy trước API; dự án cũ giữ snapshot preset, không tự chuyển sang 2.1.

Để tái hiện một bản đã phát hành, dùng cùng tag SHA cho cả bốn image:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/trial.ps1 -ImageTag sha-FULL_COMMIT_SHA
```

```sh
HAVEN_TRIAL_IMAGE_TAG=sha-FULL_COMMIT_SHA sh scripts/trial.sh
```

`trial` là kênh cập nhật; tag `sha-…` ghi nhận một bản source cụ thể. Kiểm tra
workflow **Publish tested local trial images** trên GitHub nếu tag chưa có.
Image không được lưu trực tiếp trong Git: source ở repository, image ở GitHub
Container Registry (`haven-api`, `haven-worker`, `haven-frontend`, `haven-minio`).
API và migration dùng chung image API. Workflow chỉ đổi kênh `trial` sau khi
kiểm tra Drive/CDE bằng image đã build xong và qua [cổng quét bảo mật image](IMAGE_SECURITY.md).
Lần phát hành đầu cần đặt bốn package
thành public trong GitHub Packages để người dùng kéo về không đăng nhập.

Nếu cổng đang bị dùng, giải phóng cổng hoặc dùng bản source/development với cấu hình
port đầy đủ. Với cổng frontend riêng, đổi `FRONTEND_PORT` trong `.env.trial`; các
origin Keycloak/CORS của overlay tự đi theo. Các cổng API/Keycloak/MinIO mặc định
khác chưa có tùy chọn remap trong script. Xem log để xử lý dịch vụ lỗi, không xóa
volume để thử lại.
