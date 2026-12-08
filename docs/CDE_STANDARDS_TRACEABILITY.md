# ISO 19650 / TCVN 14177: flow, trách nhiệm và bằng chứng

Phạm vi triển khai: quản lý thông tin giai đoạn chuyển giao theo preset dự án.
Tham chiếu ISO 19650-1:2018, ISO 19650-2:2018, TCVN 14177-1:2024 và
TCVN 14177-2:2024. v2.1.0 là phiên bản preset, không phải phiên bản tiêu chuẩn.

Nguồn đối chiếu công khai:

- [ISO 19650-1 — khái niệm và nguyên tắc](https://www.iso.org/standard/68078.html)
- [ISO 19650-2 — giai đoạn chuyển giao](https://www.iso.org/standard/68080.html)
- [VSQI — TCVN 14177-2:2024](https://tieuchuan.vsqi.gov.vn/tieuchuan/view?sohieu=TCVN+14177-2%3A2024)
- [UK BIM Framework, Guidance Part C](https://www.ukbimframework.org/wp-content/uploads/2021/02/Guidance-Part-C_Facilitating-the-common-data-environment-workflow-and-technical-solutions_Edition-2.pdf)

Guidance Part C diễn giải quy trình CDE và có ví dụ thuộc bối cảnh UK. Tên bảy
trường, mã suitability S/A/CR và revision P/C trong Haven là quy ước mẫu dự án,
không được coi là quy tắc bắt buộc phổ quát của ISO hay Việt Nam. Quyền và trách
nhiệm phải được các bên thống nhất theo nhiệm vụ/hợp đồng cụ thể.

## Flow preset 2.1

| Cổng kiểm soát | Hành vi phần mềm và bằng chứng |
| --- | --- |
| Thiết lập | Một workspace dự án có nhiều tổ chức, nhiều nhóm, tài khoản riêng; yêu cầu thông tin, tiêu chí, người phụ trách và TIDP/MIDP. Vai trò tổ chức độc lập với vai trò truy cập. |
| WIP | Tác giả/nhóm tạo lập làm việc; owner/workspace admin quản trị. Các bên khác không thấy WIP trong danh sách/tìm kiếm hoặc tải qua link public. |
| Kiểm tra trước Shared | Metadata, tên và phiên bản phải hợp lệ; người kiểm tra thuộc nhóm tạo lập, có quyền duyệt và khác người gửi/tác giả. |
| Shared → cho phép phát hành | Bước 1 giao cho thành viên tổ chức có trách nhiệm **lead appointed party**. Không chỉ dựa vào tên gọi hoặc quyền admin. |
| Chấp nhận trước Published | Bước 2 giao cho thành viên tổ chức có trách nhiệm **appointing party**; chạy sau bước 1. Snapshot nội dung/metadata thay đổi thì phải duyệt lại. |
| Published | Bản phát hành lưu version ID, checksum, metadata, preset binding, approvals và audit. Không sửa trực tiếp nội dung/metadata đã công bố; mở lại có lý do để hiệu chỉnh. |
| Lưu vết và bàn giao | Lịch sử phát hành được lưu ở mỗi lần chuyển, không chỉ khi chọn Archived. Hồ sơ giao nộp gắn release; nghiệm thu theo tiêu chí; gói bàn giao ghim đúng nội dung và lưu xác nhận người nhận. |

Khi ra quyết định hoặc ủy quyền, hệ thống kiểm tra lại nhóm/tổ chức còn hoạt động.
Một tài khoản có quyền manager nhưng thuộc sai bên không thể duyệt thay bước của
bên kia. Việc đăng ký nhóm không nâng quyền workspace/ACL.

## Dễ dùng và i18n

Hướng dẫn flow nằm trong màn hình thông tin dự án. Biểu mẫu tổ chức có bộ chọn
trách nhiệm chuẩn hóa; nhãn và lựa chọn dịch sang Việt/Anh/Nga/Trung. TIDP/MIDP,
trạng thái giao nộp, nghiệm thu, bàn giao, hộp nhập lý do và nút xác nhận dùng
catalog i18n. Số lượng được chèn bằng placeholder để hỗ trợ thứ tự từ từng ngôn ngữ.

Mã API, enum trách nhiệm, field key, state key và option value giữ nguyên. Nội dung
do người dùng nhập không bị dịch đè. Từ điển preset chỉ áp dụng khi source còn
khớp; bản dịch không sửa snapshot nghiệp vụ của dự án cũ.

## Kiểm chứng và phạm vi còn cần dự án quyết định

- Unit: seed so với migration snapshot; tham chiếu state/metadata/workflow;
  dữ liệu lỗi; quy trình độc lập và snapshot approval.
- PostgreSQL thật: vai trò tổ chức, roster đang hoạt động, giới hạn workspace,
  WIP trong truy cập/danh sách và quyền runtime database.
- Browser: bốn locale, giá trị API không đổi, luồng biểu mẫu, mobile viewport.
- Stack Docker thật: login, upload/quét/tải, hai bước cho phép–chấp nhận,
  publication, nghiệm thu và archive bàn giao chứa đúng bytes.

Đây là triển khai hỗ trợ quy trình và bằng chứng trong phần mềm, chưa phải một
đánh giá tuân thủ đầy đủ hoặc chứng nhận. Repository không chứa toàn văn tiêu
chuẩn có bản quyền. Chủ dự án còn phải xác lập EIR/BEP, tiêu chuẩn thông tin,
ma trận trách nhiệm, bổ nhiệm, năng lực, phương pháp sản xuất, điều khoản trao đổi,
an ninh, lưu giữ và tiêu chí nghiệm thu. Các bước chuẩn bị/huy động và đánh giá
năng lực không được tự động thay thế bằng một nút duyệt.

MVP kiểm soát và chấp nhận ở cấp hồ sơ/release. Gói bàn giao có nhiều hồ sơ; việc
đánh giá tính đầy đủ, phối hợp và nhất quán của toàn mô hình thông tin vẫn là
trách nhiệm của các bên. Receipt và phê duyệt nội bộ không thay thế chữ ký số pháp
lý. Phần vận hành tài sản ISO 19650-3 và đánh giá đầy đủ ISO 19650-5 nằm ngoài
phạm vi preset này.
