# Kiểm tra bảo mật image dùng thử

Workflow chỉ chuyển nhãn `trial` sau khi kiểm tra source, chạy stack từ image,
quét Syft/Grype và kiểm tra các luồng Drive/CDE thực tế thành công. Báo cáo gốc,
SBOM, digest image và bằng chứng kiểm tra được giữ trong artifact của workflow.
Không dùng ignore rule, khai báo VEX bên ngoài hoặc hạ mức nghiêm trọng để vượt cổng.

Node 22.23.5 và Nginx 1.30.7 được ghim bằng digest. API dùng Alpine 3.24.
Worker dùng Alpine 3.25 để có GLib/SQLite mới hơn; riêng ba gói BusyBox,
BusyBox binsh và ssl_client được ghim ở nhánh 1.37.0-r32 từ kho Alpine 3.24
có chữ ký. Đây là lựa chọn tạm thời tránh các cảnh báo ash/awk của 1.38.0,
được kiểm tra lại trên image cuối cùng. Các thư viện OCR/PDF vẫn từ Alpine 3.25.
Khi bỏ ghim cần chạy lại quét và kiểm tra OCR/PDF/IFC trong container.

Các bản vá zlib, TIFF và Tesseract cần bản dựng native độc lập từ source đã
ghim checksum/revision. Cổng đối chiếu từng binary, đường dẫn loader và kết quả
kiểm tra native; version string hoặc manifest tự khai báo không đủ.
Ba archive source upstream được lưu nguyên bytes trong
`infrastructure/native-hardening/archives/` và kiểm tra SHA-256 trước khi giải nén.
Việc build/đối chiếu native không cần tải lại archive từ bên ngoài; nguồn gốc,
revision, checksum và CVE vẫn ghi trong `sources.json` cùng bằng chứng runtime.

Có hai quy tắc phạm vi cụ thể, kiểm tra trực tiếp trên image:

`CVE-2026-119586` của `sqlite-libs`:
[mô tả của Canonical](https://ubuntu.com/security/CVE-2026-119586) xác định
lỗi ở lệnh `.recover` của **SQLite command-line shell**. Worker cần thư viện
SQLite qua NSS/Poppler nhưng không cài shell SQLite. Cổng chỉ ghi nhận
`vulnerable_code_not_present` khi kiểm tra image chính xác cho thấy:

- Duy nhất gói SQLite `sqlite-libs`, với các file chỉ là `libsqlite3.so*`.
- Duyệt đầy đủ filesystem của image (trừ `/proc`, `/sys`, `/dev` do runtime
  cung cấp), không gặp file hoặc symlink shell `sqlite`/`sqlite3`.
- Phiên bản và purl trùng báo cáo quét, SBOM và cấu hình/layer image đã đối chiếu.

Đây là kết luận **không có thành phần CLI bị ảnh hưởng**, không phải khẳng định
thư viện đã được vá. Finding gốc vẫn được giữ, bằng chứng được ghi tách khỏi
`fixedFindings`. Thêm SQLite CLI, thay đổi package inventory, thiếu quyền đọc,
đổi image hoặc xuất hiện CVE khác đều không được quy tắc này cho qua.

`CVE-2026-140044` được [mô tả ở trình theo dõi Debian](https://security-tracker.debian.org/tracker/CVE-2026-140044)
là cấu hình khởi chạy dịch vụ `httpd` của gói `busybox-extras-openrc`.
Scanner áp dụng ngưỡng phiên bản của Alpine 3.25 cho cả ba gói BusyBox 1.37
từ Alpine 3.24. Cổng chỉ xác nhận không có thành phần bị ảnh hưởng khi đúng
ba gói ở phiên bản đã rà soát `1.37.0-r32`, không có gói extras/OpenRC,
không có file/symlink dịch vụ `httpd` và binary BusyBox thực tế **không có
applet `httpd`**. Bổ sung một trong các thành phần này hoặc đổi phiên bản
sẽ làm phép kiểm tra thất bại. Kết luận này cũng được lưu riêng khỏi bản vá.
