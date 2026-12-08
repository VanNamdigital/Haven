# Haven CE — hướng dẫn MVP CDE dự án xây dựng

## Bản 2.1: CDE cho nhiều tổ chức

Chọn **v2.1.0** cho dự án mới. Mỗi bên có tổ chức, nhóm và tài khoản riêng trong
cùng workspace dự án. Khi thêm tổ chức, chọn trách nhiệm quản lý thông tin:

- **Bên giao nhiệm vụ / appointing party**: đại diện chấp nhận thông tin.
- **Bên được giao nhiệm vụ chủ trì / lead appointed party**: đại diện cho phép phát hành.
- **Bên được giao nhiệm vụ / appointed party**: nhóm tư vấn/nhà thầu tạo lập thông tin.

Đây là trách nhiệm theo phân công dự án; một tư vấn hoặc nhà thầu có thể là bên
chủ trì tùy nhiệm vụ, không suy từ tên tổ chức. Tạo nhóm cho cả bên giao nhiệm vụ
và bên chủ trì rồi thêm người có quyền manager/owner phù hợp. Người kiểm tra chia
sẻ thuộc nhóm `task_team` của hồ sơ. Người gửi và tác giả không tự duyệt.

WIP v2.1 giới hạn cho tác giả/nhóm tạo lập và owner/workspace admin, kể cả khi
bên khác có quyền manager trong workspace. Sau Shared, quyền truy cập workspace
vẫn áp dụng. Hoàn thành lần lượt kiểm tra chia sẻ → cho phép của bên chủ trì →
chấp nhận của bên giao nhiệm vụ trước Published. Quyền/roster thay đổi được kiểm
tra lại khi duyệt và ủy quyền. Xem [đối chiếu tiêu chuẩn](CDE_STANDARDS_TRACEABILITY.md).

Hai gói tải/import: [ISO 19650 v2.1](presets/iso-19650-cde-v2.1.0.json) và
[TCVN 14177 v2.1](presets/vn-construction-cde-v2.1.0.json). Seed đã có sẵn trong
bản cài mới, không cần import lại. Giữ các phần v2.0 bên dưới để tra cứu dự án cũ;
migration không tự thay snapshot đang dùng.

## Phạm vi và mẫu dự án

Haven CE giữ nguyên React, NestJS, PostgreSQL, MinIO, Keycloak và phân lớp hiện có. Tính năng CDE nằm ở lớp thông tin/quy trình/preset; Drive Core tiếp tục chịu trách nhiệm lưu trữ và quyền truy cập.

Trong **Workspaces → Tạo Workspace mới**, nhập tên, quota phù hợp với dung lượng tài khoản và chọn một mẫu đã công bố:

- **ISO 19650 v2.0.0**: WIP → SHARED → PUBLISHED → ARCHIVED, metadata, quy ước tên, duyệt độc lập, yêu cầu thông tin và bàn giao.
- **CDE xây dựng Việt Nam — TCVN 14177 v2.0.0** (key kỹ thuật giữ nguyên `vn_construction_qd258`): kế thừa quy trình trên, thêm hạng mục/giai đoạn, liên kết hợp đồng/biên bản và bắt buộc nhóm tạo lập đã đăng ký. Không yêu cầu nhà cung cấp chữ ký số giả hoặc tài khoản e-sign để chạy MVP.

Mẫu Việt Nam v1 được lưu trữ khỏi danh mục tạo mới. Snapshot và dữ liệu dự án cũ được giữ nguyên; không tự chuyển dự án đang dùng sang v2. Đánh giá quy trình và quyền trước khi người quản trị chủ động áp dụng mẫu mới.

TCVN 14177-1:2024 tương đương ISO 19650-1:2018 theo [danh mục VSQI](https://tieuchuan.vsqi.gov.vn/tieuchuan/view?sohieu=TCVN+14177-1%3A2024); xem thêm [hướng dẫn TCVN 14177-1/-2 của VSQI](https://daotao.vsqi.gov.vn/tai-lieu-huong-dan-ap-dung-tcvn-14177-12024-tcvn-14177-22024-to-chuc-va-so-hoa-thong-tin-ve-cong-trinh-xay-dung-bao-gom-mo-hinh-hoa-thong-tin-cong-trinh-bim--quan-ly-thong-tin-su-dung-mo-hinh-hoa-thong-tin-cong-trinh-t659.html). [Quyết định 258/QĐ-TTg](https://congbao.chinhphu.vn/van-ban/quyet-dinh-so-258-qd-ttg-39122.htm) là căn cứ lộ trình áp dụng BIM. Mẫu này hỗ trợ tổ chức quy trình; chưa được chứng nhận tuân thủ tiêu chuẩn. Quy tắc tên bảy trường và mã S1/A1/P01/C01 là quy ước mẫu có thể cấu hình theo dự án, không phải quy định chung cho mọi dự án Việt Nam.

## Ngôn ngữ và phạm vi tiêu chuẩn

Tên và mô tả mẫu đi qua i18n với bốn locale `vi-VN`, `en`, `ru`, `zh-CN`.
Các nhãn/bộ chọn giai đoạn và quy trình của mẫu Việt Nam cũng có từ điển tương ứng.
Chỉ bản hiển thị được dịch; mã preset, state, field, option value và API được giữ
ổn định để không phá hồ sơ hoặc tích hợp hiện có. Nội dung tùy chỉnh của dự án
không bị tự dịch đè. Migration bổ sung từ điển, không sửa snapshot quy trình cũ.

ISO 19650-1:2018 nêu khái niệm và nguyên tắc quản lý thông tin; phần 2:2018 nói về
quản lý thông tin trong giai đoạn chuyển giao tài sản. Mẫu tham chiếu cả hai,
không coi quy ước mã/tên của một quốc gia là yêu cầu phổ quát. Tương tự, mẫu Việt Nam
tham chiếu TCVN 14177-1:2024 và TCVN 14177-2:2024. `v2.0.0` là phiên bản **preset**,
không phải số phần hay năm ban hành tiêu chuẩn. Xem [ISO phần 1](https://www.iso.org/standard/19650-1)
và [ISO phần 2](https://www.iso.org/standard/19650-2). Chỉ mô tả/triển khai quy trình,
không sao chép toàn văn tiêu chuẩn có bản quyền.

## Thiết lập người và trách nhiệm

Dùng ít nhất ba tài khoản riêng cho người tạo lập, người kiểm tra và người chấp thuận phát hành. Tài khoản chỉ có vai trò toàn cục không thay thế việc phân công thành viên trong dự án.

| Vai trò workspace | Trách nhiệm thực hành |
| --- | --- |
| Owner / workspace admin | Tạo dự án, quản lý thành viên, tổ chức, nhóm và kế hoạch; bước chấp thuận phát hành cuối |
| Manager | Kiểm tra độc lập, duyệt bước được giao và nghiệm thu hồ sơ |
| Editor | Upload, metadata, thảo luận, yêu cầu duyệt và giao nộp |
| Viewer | Xem/tải nội dung được phép, thảo luận, nhận và xác nhận gói bàn giao được gửi |

Trong mục thành viên dự án, thêm người và chọn quyền phù hợp. Trong **Kế hoạch giao nộp & bàn giao thông tin**, mở **Tổ chức & nhóm bộ môn của dự án**:

1. **Thêm tổ chức**: mã `TVTK`, tên đơn vị, vai trò tư vấn thiết kế/chủ đầu tư/nhà thầu.
2. **Thêm nhóm bộ môn**: chọn tổ chức, mã `ARC`, tên nhóm kiến trúc, bộ môn.
3. **Phân công thành viên ARC**: chọn người đã là thành viên dự án rồi lưu.

Mã được chuẩn hóa chữ hoa và không đổi sau tạo để giữ liên kết hồ sơ. Có thể sửa mô tả hoặc ngừng hoạt động; lịch sử kế hoạch được giữ. Thêm người vào nhóm không tự cấp thêm quyền. Người xem không thể quản trị danh mục. Thành viên bị xóa khỏi dự án cũng bị gỡ khỏi nhóm.

## Luồng nghiệp vụ từ đầu đến cuối

1. Trong tab **Yêu cầu thông tin**, thêm EIR, mã/tiêu đề và tiêu chí nghiệm thu bắt buộc.
2. Trong **Kế hoạch giao nộp**, thêm hồ sơ TIDP/MIDP: mã hồ sơ, nhóm `ARC`, gói thầu, người phụ trách thuộc nhóm, ngày/mốc giao nộp, liên kết EIR. Có thể đặt hồ sơ cần nghiệm thu trước và điều chỉnh baseline có lý do.
3. Mở tài liệu workspace, tạo thư mục và upload bản vẽ PDF. Chờ quét antivirus sạch. Refresh để xác nhận dữ liệu được lưu; tải xuống để đối chiếu.
4. Điền metadata theo mẫu. Ví dụ tên `DEMO-ARC-ZZ-00-DR-A-0001.pdf`, project_code `DEMO`, originator `ARC`, volume_system `ZZ`, level_location `00`, document_type `DR`, discipline `A`, sequence_number `0001`, suitability `S1`, revision `P01`, classification và classification_system theo dự án; title, task_team `ARC`, contract_package, hang_muc và giai_doan. Nhóm chưa đăng ký/ngừng hoạt động sẽ chặn phát hành ở mẫu Việt Nam v2.
5. Dùng comments trao đổi về đúng hồ sơ. Khởi tạo quy trình duyệt chia sẻ; manager khác người yêu cầu kiểm tra và duyệt trong hộp phê duyệt. Chuyển WIP → SHARED sau khi đủ điều kiện.
6. Nếu sửa metadata/nội dung sau duyệt, bản duyệt cũ không còn đủ điều kiện phát hành; gửi/hoàn tất duyệt lại snapshot mới. Đây là kiểm soát cố ý, không phải lỗi lưu.
7. Chuẩn bị metadata phát hành (mẫu kiểm thử dùng revision `C01`, suitability `A1`), khởi tạo duyệt phát hành. Manager duyệt bước kiểm tra; owner/admin khác người yêu cầu duyệt bước cuối. Chuyển SHARED → PUBLISHED. Bản phát hành ghim đúng file version và metadata đã duyệt; editor không sửa trực tiếp metadata của bản đã công bố.
8. Quay lại kế hoạch, **Giao nộp** và chọn bản phát hành. Người kiểm tra độc lập **Nghiệm thu** bằng tiêu chí và bằng chứng; người giao nộp không tự nghiệm thu. Có thể trả lại với nhận xét nếu chưa đạt.
9. Chọn hồ sơ đã nghiệm thu, chọn người nhận, **Tạo gói** bàn giao. Người nhận xem manifest, xác nhận chấp nhận/từ chối và tải archive TAR. Gói chứa đúng dữ liệu của bản phát hành đã nghiệm thu; không tự thay bằng phiên bản mới nhất.

Thông báo trong app hoạt động; email ở cấu hình kiểm thử được giữ trong MailHog. Cần cấu hình SMTP thật để mời/nhắc việc qua email bên ngoài. Phê duyệt và receipt là bằng chứng nội bộ trong hệ thống, không được coi là chữ ký số pháp lý.

## Kiểm tra và xử lý lỗi

Chạy theo README: `npm run test:mvp` và `npm run test:cde`. Dùng tài khoản quản trị kiểm thử riêng; CDE smoke tạo ba người giả `@example.test` và dự án `CDE acceptance ...`, giữ lại dữ liệu để kiểm tra. Không chạy lặp trên tài khoản/quota dự án thật.

- Sai mật khẩu: Keycloak từ chối; dùng đúng tài khoản/realm.
- Không có quyền: quản trị dự án kiểm tra membership/ACL, không thêm quyền bằng cách gán nhóm.
- Không có nhóm hợp lệ/người phụ trách ngoài nhóm: bổ sung tổ chức/nhóm/roster trước khi lập kế hoạch hoặc phát hành.
- Thiếu metadata, duyệt chưa xong hoặc snapshot đã đổi: xem lỗi và cập nhật hồ sơ/gửi duyệt lại; không tắt guard.
- Upload chờ quét: kiểm tra worker, ClamAV và `/health/ready`; tệp chưa sạch không được tải như bản đã duyệt.
- Hết quota: giảm quota cấp mới hoặc tăng pool hợp lệ; không xóa dữ liệu để né kiểm soát.

Xem [kết quả xác minh và giới hạn vận hành](MVP_VALIDATION.md). Các tính năng Office/BIM/OCR, khôi phục thảm họa và chữ ký số cần kiểm thử riêng trước khi cam kết cho dự án thật.
