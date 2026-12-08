// Frozen migration data. Do not import live seed definitions.
export const MULTI_PARTY_PRESETS = [
  {
    "key": "iso_19650_cde",
    "name": "ISO 19650 CDE",
    "description": "Multi-party CDE: task-team sharing review, lead appointed party authorization and appointing party acceptance; immutable releases, information requirements, TIDP/MIDP and handover. Configure appointments and project conventions before use.",
    "semver": "2.1.0",
    "isSystem": true,
    "schema": {
      "i18n": {
        "defaultLocale": "en",
        "entries": {
          "metadataSchema.project_code.label": {
            "source": "Project Code",
            "translations": {
              "en": "Project code",
              "vi-VN": "Mã dự án",
              "ru": "Код проекта",
              "zh-CN": "项目代码"
            }
          },
          "metadataSchema.originator.label": {
            "source": "Originator",
            "translations": {
              "en": "Originator",
              "vi-VN": "Đơn vị tạo lập",
              "ru": "Организация-автор",
              "zh-CN": "编制单位"
            }
          },
          "metadataSchema.volume_system.label": {
            "source": "Volume / System",
            "translations": {
              "en": "Volume / System",
              "vi-VN": "Phân khu / Hệ thống",
              "ru": "Зона / Система",
              "zh-CN": "分区 / 系统"
            }
          },
          "metadataSchema.level_location.label": {
            "source": "Level / Location",
            "translations": {
              "en": "Level / Location",
              "vi-VN": "Tầng / Vị trí",
              "ru": "Уровень / Расположение",
              "zh-CN": "楼层 / 位置"
            }
          },
          "metadataSchema.document_type.label": {
            "source": "Document Type",
            "translations": {
              "en": "Document type",
              "vi-VN": "Loại tài liệu",
              "ru": "Тип документа",
              "zh-CN": "文件类型"
            }
          },
          "metadataSchema.discipline.label": {
            "source": "Discipline / Role",
            "translations": {
              "en": "Discipline / Role",
              "vi-VN": "Bộ môn / Vai trò",
              "ru": "Дисциплина / Роль",
              "zh-CN": "专业 / 角色"
            }
          },
          "metadataSchema.sequence_number.label": {
            "source": "Sequence Number",
            "translations": {
              "en": "Sequence number",
              "vi-VN": "Số thứ tự",
              "ru": "Порядковый номер",
              "zh-CN": "序号"
            }
          },
          "metadataSchema.suitability.label": {
            "source": "Suitability",
            "translations": {
              "en": "Suitability",
              "vi-VN": "Mục đích sử dụng",
              "ru": "Назначение информации",
              "zh-CN": "信息用途"
            }
          },
          "metadataSchema.revision.label": {
            "source": "Revision",
            "translations": {
              "en": "Revision",
              "vi-VN": "Lần sửa đổi",
              "ru": "Редакция",
              "zh-CN": "修订版"
            }
          },
          "metadataSchema.classification.label": {
            "source": "Mã phân loại",
            "translations": {
              "en": "Classification code",
              "vi-VN": "Mã phân loại",
              "ru": "Код классификации",
              "zh-CN": "分类代码"
            }
          },
          "metadataSchema.classification_system.label": {
            "source": "Hệ thống phân loại",
            "translations": {
              "en": "Classification system",
              "vi-VN": "Hệ thống phân loại",
              "ru": "Система классификации",
              "zh-CN": "分类体系"
            }
          },
          "metadataSchema.title.label": {
            "source": "Tiêu đề thông tin",
            "translations": {
              "en": "Information title",
              "vi-VN": "Tiêu đề thông tin",
              "ru": "Название информации",
              "zh-CN": "信息标题"
            }
          },
          "metadataSchema.task_team.label": {
            "source": "Nhóm tạo lập thông tin",
            "translations": {
              "en": "Task team",
              "vi-VN": "Nhóm tạo lập thông tin",
              "ru": "Рабочая группа",
              "zh-CN": "任务团队"
            }
          },
          "metadataSchema.contract_package.label": {
            "source": "Gói thầu",
            "translations": {
              "en": "Contract package",
              "vi-VN": "Gói thầu",
              "ru": "Пакет контракта",
              "zh-CN": "合同包"
            }
          },
          "metadataSchema.description.label": {
            "source": "Mô tả",
            "translations": {
              "en": "Description",
              "vi-VN": "Mô tả",
              "ru": "Описание",
              "zh-CN": "描述"
            }
          },
          "metadataSchema.security_classification.label": {
            "source": "Mức độ nhạy cảm",
            "translations": {
              "en": "Security classification",
              "vi-VN": "Mức độ nhạy cảm",
              "ru": "Классификация безопасности",
              "zh-CN": "安全分类"
            }
          },
          "metadataSchema.delivery_milestone.label": {
            "source": "Mốc giao nộp",
            "translations": {
              "en": "Delivery milestone",
              "vi-VN": "Mốc giao nộp",
              "ru": "Этап передачи",
              "zh-CN": "交付里程碑"
            }
          },
          "metadataSchema.planned_delivery_date.label": {
            "source": "Ngày dự kiến giao nộp",
            "translations": {
              "en": "Planned delivery date",
              "vi-VN": "Ngày dự kiến giao nộp",
              "ru": "Плановая дата передачи",
              "zh-CN": "计划交付日期"
            }
          },
          "metadataSchema.information_requirement.label": {
            "source": "Tham chiếu yêu cầu thông tin",
            "translations": {
              "en": "Information requirement reference",
              "vi-VN": "Tham chiếu yêu cầu thông tin",
              "ru": "Ссылка на требования к информации",
              "zh-CN": "信息要求引用"
            }
          },
          "metadataSchema.level_of_information_need.label": {
            "source": "Mức độ nhu cầu thông tin",
            "translations": {
              "en": "Level of information need",
              "vi-VN": "Mức độ nhu cầu thông tin",
              "ru": "Уровень информационной потребности",
              "zh-CN": "信息需求等级"
            }
          },
          "metadataSchema.asset_identifier.label": {
            "source": "Mã tài sản",
            "translations": {
              "en": "Asset identifier",
              "vi-VN": "Mã tài sản",
              "ru": "Идентификатор актива",
              "zh-CN": "资产标识符"
            }
          },
          "metadataSchema.handover_package.label": {
            "source": "Gói bàn giao",
            "translations": {
              "en": "Handover package",
              "vi-VN": "Gói bàn giao",
              "ru": "Пакет передачи",
              "zh-CN": "移交包"
            }
          },
          "metadataSchema.project_code.aiHint": {
            "source": "Mã dự án (2-6 ký tự)",
            "translations": {
              "en": "Project code (2–6 characters)",
              "vi-VN": "Mã dự án (2–6 ký tự)",
              "ru": "Код проекта (2–6 символов)",
              "zh-CN": "项目代码（2–6 个字符）"
            }
          },
          "metadataSchema.originator.aiHint": {
            "source": "Mã tác giả/công ty (2-6 ký tự)",
            "translations": {
              "en": "Author / company code (2–6 characters)",
              "vi-VN": "Mã tác giả / đơn vị (2–6 ký tự)",
              "ru": "Код автора / организации (2–6 символов)",
              "zh-CN": "作者 / 单位代码（2–6 个字符）"
            }
          },
          "metadataSchema.suitability.aiHint": {
            "source": "Mã mục đích sử dụng theo quy ước dự án; không thay thế trạng thái CDE.",
            "translations": {
              "en": "Purpose code defined by the project; it does not replace the CDE state.",
              "vi-VN": "Mã mục đích sử dụng theo quy ước dự án; không thay thế trạng thái CDE.",
              "ru": "Код назначения по правилам проекта; он не заменяет состояние CDE.",
              "zh-CN": "按项目约定定义的用途代码；不替代 CDE 状态。"
            }
          },
          "metadataSchema.classification_system.aiHint": {
            "source": "Ví dụ Uniclass hoặc hệ thống phân loại được dự án phê duyệt.",
            "translations": {
              "en": "For example, Uniclass or a classification system approved by the project.",
              "vi-VN": "Ví dụ Uniclass hoặc hệ thống phân loại được dự án phê duyệt.",
              "ru": "Например, Uniclass или система классификации, утверждённая для проекта.",
              "zh-CN": "例如 Uniclass 或项目批准的分类体系。"
            }
          },
          "metadataSchema.security_classification.aiHint": {
            "source": "Nhãn phân loại; quyền truy cập phải được thiết lập qua ACL.",
            "translations": {
              "en": "Classification label; configure access permissions through ACL.",
              "vi-VN": "Nhãn phân loại; quyền truy cập được thiết lập qua danh sách kiểm soát truy cập (ACL).",
              "ru": "Метка классификации; права доступа задаются через ACL.",
              "zh-CN": "分类标签；请通过访问控制列表（ACL）配置访问权限。"
            }
          },
          "metadataSchema.security_classification.options.public": {
            "source": "public",
            "translations": {
              "en": "Public",
              "vi-VN": "Công khai",
              "ru": "Общедоступно",
              "zh-CN": "公开"
            }
          },
          "metadataSchema.security_classification.options.internal": {
            "source": "internal",
            "translations": {
              "en": "Internal",
              "vi-VN": "Nội bộ",
              "ru": "Внутренний доступ",
              "zh-CN": "内部"
            }
          },
          "metadataSchema.security_classification.options.confidential": {
            "source": "confidential",
            "translations": {
              "en": "Confidential",
              "vi-VN": "Bảo mật",
              "ru": "Конфиденциально",
              "zh-CN": "保密"
            }
          },
          "metadataSchema.security_classification.options.restricted": {
            "source": "restricted",
            "translations": {
              "en": "Restricted",
              "vi-VN": "Hạn chế",
              "ru": "Ограниченный доступ",
              "zh-CN": "受限"
            }
          },
          "validationRules.iso_naming.label": {
            "source": "Project information container naming profile",
            "translations": {
              "en": "Project information container naming profile",
              "vi-VN": "Quy tắc đặt tên hồ sơ thông tin của dự án",
              "ru": "Правила именования информационных контейнеров проекта",
              "zh-CN": "项目信息容器命名规则"
            }
          },
          "validationRules.iso_extension.label": {
            "source": "Allowed engineering extensions",
            "translations": {
              "en": "Allowed engineering extensions",
              "vi-VN": "Định dạng hồ sơ kỹ thuật được phép",
              "ru": "Разрешённые форматы инженерных файлов",
              "zh-CN": "允许的工程文件格式"
            }
          },
          "validationRules.iso_naming.message": {
            "source": "Tên file phải gồm 7 trường: [Dự án]-[Tác giả]-[Khu vực]-[Tầng]-[Loại]-[Bộ môn]-[Số thứ tự].ext (Ví dụ: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
            "translations": {
              "en": "File names must contain 7 fields: [Project]-[Originator]-[Volume]-[Level]-[Type]-[Discipline]-[Sequence].ext (example: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
              "vi-VN": "Tên tệp gồm 7 trường: [Dự án]-[Đơn vị]-[Phân khu]-[Tầng]-[Loại]-[Bộ môn]-[Số thứ tự].ext (ví dụ: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
              "ru": "Имя файла должно содержать 7 полей: [Проект]-[Автор]-[Зона]-[Уровень]-[Тип]-[Дисциплина]-[Номер].ext (пример: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
              "zh-CN": "文件名须包含 7 个字段：[项目]-[编制单位]-[分区]-[楼层]-[类型]-[专业]-[序号].ext（示例：TEST-DSE-ZZ-00-DR-Z-0001.pdf）"
            }
          },
          "validationRules.iso_naming.namingFields.project.label": {
            "source": "Dự án (Project)",
            "translations": {
              "en": "Project",
              "vi-VN": "Dự án",
              "ru": "Проект",
              "zh-CN": "项目"
            }
          },
          "validationRules.iso_naming.namingFields.originator.label": {
            "source": "Đơn vị (Originator)",
            "translations": {
              "en": "Originator",
              "vi-VN": "Đơn vị tạo lập",
              "ru": "Организация-автор",
              "zh-CN": "编制单位"
            }
          },
          "validationRules.iso_naming.namingFields.volume.label": {
            "source": "Phân khu (Volume / System)",
            "translations": {
              "en": "Volume / System",
              "vi-VN": "Phân khu / Hệ thống",
              "ru": "Зона / Система",
              "zh-CN": "分区 / 系统"
            }
          },
          "validationRules.iso_naming.namingFields.level.label": {
            "source": "Tầng (Level / Location)",
            "translations": {
              "en": "Level / Location",
              "vi-VN": "Tầng / Vị trí",
              "ru": "Уровень / Расположение",
              "zh-CN": "楼层 / 位置"
            }
          },
          "validationRules.iso_naming.namingFields.documentType.label": {
            "source": "Loại tài liệu (Type)",
            "translations": {
              "en": "Document type",
              "vi-VN": "Loại tài liệu",
              "ru": "Тип документа",
              "zh-CN": "文件类型"
            }
          },
          "validationRules.iso_naming.namingFields.discipline.label": {
            "source": "Bộ môn (Role)",
            "translations": {
              "en": "Discipline",
              "vi-VN": "Bộ môn",
              "ru": "Дисциплина",
              "zh-CN": "专业"
            }
          },
          "validationRules.iso_naming.namingFields.sequence.label": {
            "source": "Số thứ tự (Number)",
            "translations": {
              "en": "Sequence number",
              "vi-VN": "Số thứ tự",
              "ru": "Порядковый номер",
              "zh-CN": "序号"
            }
          },
          "uiModules.rfis.label": {
            "source": "rfis",
            "translations": {
              "en": "Requests for information (RFI)",
              "vi-VN": "Yêu cầu thông tin (RFI)",
              "ru": "Запросы информации (RFI)",
              "zh-CN": "信息请求（RFI）"
            }
          },
          "description": {
            "source": "Multi-party CDE: task-team sharing review, lead appointed party authorization and appointing party acceptance; immutable releases, information requirements, TIDP/MIDP and handover. Configure appointments and project conventions before use.",
            "translations": {
              "en": "ISO 19650-1/-2:2018: multi-party information management, task-team sharing review, lead appointed party authorization, appointing party acceptance, TIDP/MIDP and handover. Agree project conventions and appointments. This template is not compliance certification.",
              "vi-VN": "ISO 19650-1/-2:2018: quản lý thông tin nhiều bên, nhóm tạo lập kiểm tra chia sẻ, bên chủ trì cho phép phát hành, bên giao nhiệm vụ chấp nhận, TIDP/MIDP và bàn giao. Thống nhất quy ước và phân công theo dự án. Mẫu không phải chứng nhận tuân thủ.",
              "ru": "ISO 19650-1/-2:2018: управление информацией нескольких сторон, проверка рабочей группой, разрешение ведущей назначенной стороны, принятие назначающей стороной, TIDP/MIDP и передача. Согласуйте правила и назначения проекта. Шаблон не является сертификатом соответствия.",
              "zh-CN": "ISO 19650-1/-2:2018：多方信息管理、任务团队共享审核、牵头受委任方授权、委任方接受、TIDP/MIDP 及移交。请约定项目规则和职责。本模板不代表合规认证。"
            }
          },
          "lifecycleStates.wip.name": {
            "source": "WIP",
            "translations": {
              "en": "Working information",
              "vi-VN": "Đang thực hiện (WIP)",
              "ru": "В работе (WIP)",
              "zh-CN": "工作中（WIP）"
            }
          },
          "lifecycleStates.shared.name": {
            "source": "Shared",
            "translations": {
              "en": "Shared information",
              "vi-VN": "Đã chia sẻ (Shared)",
              "ru": "Общая информация (Shared)",
              "zh-CN": "已共享（Shared）"
            }
          },
          "lifecycleStates.published.name": {
            "source": "Published",
            "translations": {
              "en": "Published information",
              "vi-VN": "Đã phát hành (Published)",
              "ru": "Опубликовано (Published)",
              "zh-CN": "已发布（Published）"
            }
          },
          "lifecycleStates.archived.name": {
            "source": "Archived",
            "translations": {
              "en": "Archived information",
              "vi-VN": "Đã lưu trữ (Archived)",
              "ru": "В архиве (Archived)",
              "zh-CN": "已归档（Archived）"
            }
          },
          "approvalWorkflows.iso_share_approval.name": {
            "source": "Kiểm tra và chấp thuận chia sẻ",
            "translations": {
              "en": "Information check and sharing approval",
              "vi-VN": "Kiểm tra và chấp thuận chia sẻ",
              "ru": "Проверка информации и согласование обмена",
              "zh-CN": "信息检查与共享审批"
            }
          },
          "approvalWorkflows.iso_publish_approval.name": {
            "source": "Cho phép phát hành và chấp nhận thông tin",
            "translations": {
              "en": "Authorization and acceptance for publication",
              "vi-VN": "Cho phép phát hành và chấp nhận thông tin",
              "ru": "Разрешение публикации и приёмка информации",
              "zh-CN": "发布授权与信息验收"
            }
          },
          "approvalWorkflows.iso_share_approval.steps.step_check_share.name": {
            "source": "Kiểm tra chất lượng và chấp thuận Shared",
            "translations": {
              "en": "Quality check and approval for Shared",
              "vi-VN": "Kiểm tra chất lượng và chấp thuận chia sẻ",
              "ru": "Проверка качества и согласование обмена",
              "zh-CN": "质量检查与共享审批"
            }
          },
          "approvalWorkflows.iso_publish_approval.steps.step_review.name": {
            "source": "Lead appointed party authorization",
            "translations": {
              "en": "Lead appointed party authorization",
              "vi-VN": "Bên được chỉ định chính cho phép phát hành",
              "ru": "Разрешение ведущей назначенной стороны",
              "zh-CN": "主要受委托方授权"
            }
          },
          "approvalWorkflows.iso_publish_approval.steps.step_approve.name": {
            "source": "Appointing party acceptance",
            "translations": {
              "en": "Appointing party acceptance",
              "vi-VN": "Bên chỉ định chấp nhận thông tin",
              "ru": "Приёмка назначающей стороной",
              "zh-CN": "委托方验收"
            }
          },
          "uiModules.documents.label": {
            "source": "documents",
            "translations": {
              "en": "Documents",
              "vi-VN": "Tài liệu",
              "ru": "Документы",
              "zh-CN": "文档"
            }
          },
          "uiModules.drawings.label": {
            "source": "drawings",
            "translations": {
              "en": "Technical Drawings",
              "vi-VN": "Bản vẽ kỹ thuật",
              "ru": "Технические чертежи",
              "zh-CN": "工程图纸"
            }
          },
          "uiModules.models.label": {
            "source": "models",
            "translations": {
              "en": "3D / BIM Models",
              "vi-VN": "Mô hình 3D / BIM",
              "ru": "3D / BIM Модели",
              "zh-CN": "三维 / BIM 模型"
            }
          },
          "uiModules.transmittals.label": {
            "source": "transmittals",
            "translations": {
              "en": "Transmittals",
              "vi-VN": "Công văn & Tài liệu",
              "ru": "Трансмитталы",
              "zh-CN": "电子图档交接单"
            }
          },
          "uiModules.logs.label": {
            "source": "logs",
            "translations": {
              "en": "Audit Log",
              "vi-VN": "Nhật ký thao tác",
              "ru": "Журнал аудита",
              "zh-CN": "审计日志"
            }
          },
          "name": {
            "source": "ISO 19650 CDE",
            "translations": {
              "en": "ISO 19650 CDE",
              "vi-VN": "CDE theo ISO 19650",
              "ru": "Среда общих данных — ISO 19650",
              "zh-CN": "ISO 19650 通用数据环境"
            }
          },
          "metadataSchema.suitability.options.S0": {
            "source": "S0",
            "translations": {
              "vi-VN": "S0 — Chưa được chia sẻ",
              "en": "S0 — Work in progress",
              "ru": "S0 — В работе",
              "zh-CN": "S0 — 进行中"
            }
          },
          "metadataSchema.suitability.options.S1": {
            "source": "S1",
            "translations": {
              "vi-VN": "S1 — Phối hợp",
              "en": "S1 — Coordination",
              "ru": "S1 — Координация",
              "zh-CN": "S1 — 协调"
            }
          },
          "metadataSchema.suitability.options.S2": {
            "source": "S2",
            "translations": {
              "vi-VN": "S2 — Tham khảo thông tin",
              "en": "S2 — Information",
              "ru": "S2 — Для информации",
              "zh-CN": "S2 — 供参考"
            }
          },
          "metadataSchema.suitability.options.S3": {
            "source": "S3",
            "translations": {
              "vi-VN": "S3 — Rà soát và góp ý",
              "en": "S3 — Review and comment",
              "ru": "S3 — Проверка и комментарии",
              "zh-CN": "S3 — 审查与意见"
            }
          },
          "metadataSchema.suitability.options.S4": {
            "source": "S4",
            "translations": {
              "vi-VN": "S4 — Chấp thuận giai đoạn",
              "en": "S4 — Stage approval",
              "ru": "S4 — Согласование этапа",
              "zh-CN": "S4 — 阶段批准"
            }
          },
          "metadataSchema.suitability.options.S6": {
            "source": "S6",
            "translations": {
              "vi-VN": "S6 — Cho phép mô hình thông tin",
              "en": "S6 — Information model authorization",
              "ru": "S6 — Разрешение информационной модели",
              "zh-CN": "S6 — 信息模型授权"
            }
          },
          "metadataSchema.suitability.options.A1": {
            "source": "A1",
            "translations": {
              "vi-VN": "A1 — Đã chấp nhận cho giai đoạn 1",
              "en": "A1 — Accepted for stage 1",
              "ru": "A1 — Принято для этапа 1",
              "zh-CN": "A1 — 已接受用于阶段 1"
            }
          },
          "metadataSchema.suitability.options.A2": {
            "source": "A2",
            "translations": {
              "vi-VN": "A2 — Đã chấp nhận cho giai đoạn 2",
              "en": "A2 — Accepted for stage 2",
              "ru": "A2 — Принято для этапа 2",
              "zh-CN": "A2 — 已接受用于阶段 2"
            }
          },
          "metadataSchema.suitability.options.A3": {
            "source": "A3",
            "translations": {
              "vi-VN": "A3 — Đã chấp nhận cho giai đoạn 3",
              "en": "A3 — Accepted for stage 3",
              "ru": "A3 — Принято для этапа 3",
              "zh-CN": "A3 — 已接受用于阶段 3"
            }
          },
          "metadataSchema.suitability.options.A4": {
            "source": "A4",
            "translations": {
              "vi-VN": "A4 — Đã chấp nhận cho giai đoạn 4",
              "en": "A4 — Accepted for stage 4",
              "ru": "A4 — Принято для этапа 4",
              "zh-CN": "A4 — 已接受用于阶段 4"
            }
          },
          "metadataSchema.suitability.options.CR": {
            "source": "CR",
            "translations": {
              "vi-VN": "CR — Hồ sơ hoàn thành theo quy ước dự án",
              "en": "CR — As-constructed record (project convention)",
              "ru": "CR — Исполнительная документация (правило проекта)",
              "zh-CN": "CR — 竣工记录（项目约定）"
            }
          }
        }
      },
      "informationManagement": {
        "revision": 2,
        "enabled": true,
        "workingState": "wip",
        "releaseStates": [
          "shared",
          "published"
        ],
        "deliveryPlanning": true,
        "handover": true,
        "requireRegisteredTeams": true,
        "restrictWipToTaskTeam": true
      },
      "uiModules": [
        {
          "key": "documents",
          "enabled": true
        },
        {
          "key": "drawings",
          "enabled": true
        },
        {
          "key": "models",
          "enabled": true
        },
        {
          "key": "transmittals",
          "enabled": true
        },
        {
          "key": "rfis",
          "enabled": true
        },
        {
          "key": "logs",
          "enabled": true
        }
      ],
      "lifecycleStates": {
        "states": [
          {
            "key": "wip",
            "name": "WIP",
            "color": "#FF9800",
            "allowedRoles": [
              "editor",
              "contributor",
              "manager",
              "owner"
            ]
          },
          {
            "key": "shared",
            "name": "Shared",
            "color": "#2196F3",
            "allowedRoles": [
              "editor",
              "manager",
              "owner"
            ]
          },
          {
            "key": "published",
            "name": "Published",
            "color": "#4CAF50",
            "allowedRoles": [
              "manager",
              "owner"
            ],
            "readOnly": true
          },
          {
            "key": "archived",
            "name": "Archived",
            "color": "#9E9E9E",
            "allowedRoles": [
              "owner"
            ],
            "readOnly": true
          }
        ],
        "transitions": [
          {
            "from": "wip",
            "to": "shared",
            "guards": [
              {
                "type": "metadata_required",
                "config": {
                  "keys": [
                    "project_code",
                    "originator",
                    "volume_system",
                    "level_location",
                    "document_type",
                    "discipline",
                    "sequence_number",
                    "suitability",
                    "revision",
                    "classification",
                    "classification_system",
                    "title",
                    "task_team",
                    "contract_package"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "suitability",
                  "values": [
                    "S1",
                    "S2",
                    "S3",
                    "S4",
                    "S6"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "revision",
                  "pattern": "^P\\d{2}(\\.\\d{2})?$"
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "sequence_number",
                  "pattern": "^\\d{4,6}$"
                }
              },
              {
                "type": "approval_complete",
                "config": {
                  "workflowKey": "iso_share_approval"
                }
              }
            ],
            "actions": [],
            "slaHours": 24
          },
          {
            "from": "shared",
            "to": "published",
            "guards": [
              {
                "type": "metadata_required",
                "config": {
                  "keys": [
                    "project_code",
                    "originator",
                    "volume_system",
                    "level_location",
                    "document_type",
                    "discipline",
                    "sequence_number",
                    "suitability",
                    "revision",
                    "classification",
                    "classification_system",
                    "title",
                    "task_team",
                    "contract_package"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "suitability",
                  "values": [
                    "A1",
                    "A2",
                    "A3",
                    "A4",
                    "CR"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "revision",
                  "pattern": "^C\\d{2}$"
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "sequence_number",
                  "pattern": "^\\d{4,6}$"
                }
              },
              {
                "type": "approval_complete",
                "config": {
                  "workflowKey": "iso_publish_approval"
                }
              }
            ],
            "actions": [],
            "slaHours": 72
          },
          {
            "from": "published",
            "to": "archived",
            "guards": [],
            "actions": []
          },
          {
            "from": "shared",
            "to": "wip",
            "guards": [
              {
                "type": "reason_required",
                "config": {}
              }
            ],
            "actions": []
          },
          {
            "from": "published",
            "to": "wip",
            "guards": [
              {
                "type": "role",
                "config": {
                  "roles": [
                    "owner",
                    "manager",
                    "workspace_admin"
                  ]
                }
              },
              {
                "type": "reason_required",
                "config": {}
              }
            ],
            "actions": []
          }
        ]
      },
      "metadataSchema": [
        {
          "key": "project_code",
          "label": "Project Code",
          "type": "text",
          "required": true,
          "aiHint": "Mã dự án (2-6 ký tự)"
        },
        {
          "key": "originator",
          "label": "Originator",
          "type": "text",
          "required": true,
          "aiHint": "Mã tác giả/công ty (2-6 ký tự)"
        },
        {
          "key": "volume_system",
          "label": "Volume / System",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "ZZ"
          }
        },
        {
          "key": "level_location",
          "label": "Level / Location",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "00"
          }
        },
        {
          "key": "document_type",
          "label": "Document Type",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "DR"
          }
        },
        {
          "key": "discipline",
          "label": "Discipline / Role",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "Z"
          }
        },
        {
          "key": "sequence_number",
          "label": "Sequence Number",
          "type": "text",
          "required": true,
          "config": {
            "pattern": "^\\d{4,6}$"
          }
        },
        {
          "key": "suitability",
          "label": "Suitability",
          "type": "select",
          "required": true,
          "config": {
            "defaultValue": "S0",
            "options": [
              "S0",
              "S1",
              "S2",
              "S3",
              "S4",
              "S6",
              "A1",
              "A2",
              "A3",
              "A4",
              "CR"
            ]
          },
          "aiHint": "Mã mục đích sử dụng theo quy ước dự án; không thay thế trạng thái CDE."
        },
        {
          "key": "revision",
          "label": "Revision",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "P01.01",
            "pattern": "^(P\\d{2}(\\.\\d{2})?|C\\d{2})$"
          }
        },
        {
          "key": "classification",
          "label": "Mã phân loại",
          "type": "text",
          "required": true
        },
        {
          "key": "classification_system",
          "label": "Hệ thống phân loại",
          "type": "text",
          "required": true,
          "aiHint": "Ví dụ Uniclass hoặc hệ thống phân loại được dự án phê duyệt."
        },
        {
          "key": "title",
          "label": "Tiêu đề thông tin",
          "type": "text",
          "required": true
        },
        {
          "key": "task_team",
          "label": "Nhóm tạo lập thông tin",
          "type": "text",
          "required": true
        },
        {
          "key": "contract_package",
          "label": "Gói thầu",
          "type": "text",
          "required": true
        },
        {
          "key": "description",
          "label": "Mô tả",
          "type": "text",
          "required": false
        },
        {
          "key": "security_classification",
          "label": "Mức độ nhạy cảm",
          "type": "select",
          "required": false,
          "config": {
            "options": [
              "public",
              "internal",
              "confidential",
              "restricted"
            ]
          },
          "aiHint": "Nhãn phân loại; quyền truy cập phải được thiết lập qua ACL."
        },
        {
          "key": "delivery_milestone",
          "label": "Mốc giao nộp",
          "type": "text",
          "required": false
        },
        {
          "key": "planned_delivery_date",
          "label": "Ngày dự kiến giao nộp",
          "type": "date",
          "required": false
        },
        {
          "key": "information_requirement",
          "label": "Tham chiếu yêu cầu thông tin",
          "type": "text",
          "required": false
        },
        {
          "key": "level_of_information_need",
          "label": "Mức độ nhu cầu thông tin",
          "type": "text",
          "required": false
        },
        {
          "key": "asset_identifier",
          "label": "Mã tài sản",
          "type": "text",
          "required": false
        },
        {
          "key": "handover_package",
          "label": "Gói bàn giao",
          "type": "text",
          "required": false
        }
      ],
      "validationRules": [
        {
          "key": "iso_naming",
          "label": "Project information container naming profile",
          "kind": "naming",
          "severity": "BLOCK",
          "pattern": "^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{1,2}-\\d{4,6}\\.\\w+$",
          "config": {
            "metadataPattern": "^([A-Z0-9]{2,6})-([A-Z0-9]{2,6})-([A-Z0-9]{2})-([A-Z0-9]{2})-([A-Z0-9]{2})-([A-Z0-9]{1,2})-(\\d{4,6})\\.\\w+$",
            "metadataFields": [
              "project_code",
              "originator",
              "volume_system",
              "level_location",
              "document_type",
              "discipline",
              "sequence_number"
            ],
            "namingFields": [
              {
                "key": "project",
                "label": "Dự án (Project)",
                "defaultValue": "TEST",
                "uppercase": true
              },
              {
                "key": "originator",
                "label": "Đơn vị (Originator)",
                "defaultValue": "DSE",
                "uppercase": true
              },
              {
                "key": "volume",
                "label": "Phân khu (Volume / System)",
                "defaultValue": "ZZ",
                "uppercase": true
              },
              {
                "key": "level",
                "label": "Tầng (Level / Location)",
                "defaultValue": "00",
                "uppercase": true
              },
              {
                "key": "documentType",
                "label": "Loại tài liệu (Type)",
                "defaultValue": "DR",
                "uppercase": true
              },
              {
                "key": "discipline",
                "label": "Bộ môn (Role)",
                "defaultValue": "Z",
                "uppercase": true
              },
              {
                "key": "sequence",
                "label": "Số thứ tự (Number)",
                "defaultValue": "0001"
              }
            ]
          },
          "message": "Tên file phải gồm 7 trường: [Dự án]-[Tác giả]-[Khu vực]-[Tầng]-[Loại]-[Bộ môn]-[Số thứ tự].ext (Ví dụ: TEST-DSE-ZZ-00-DR-Z-0001.pdf)"
        },
        {
          "key": "iso_extension",
          "label": "Allowed engineering extensions",
          "kind": "extension",
          "severity": "WARNING",
          "extensions": [
            "pdf",
            "dwg",
            "dxf",
            "ifc",
            "ifczip",
            "rvt",
            "rfa",
            "nwc",
            "nwd",
            "bcf",
            "bcfzip",
            "ids",
            "docx",
            "xlsx",
            "csv",
            "xml",
            "zip",
            "jpg",
            "jpeg",
            "png",
            "tif",
            "tiff",
            "e57",
            "las",
            "laz"
          ]
        }
      ],
      "approvalWorkflows": [
        {
          "key": "iso_share_approval",
          "preventSelfApproval": true,
          "requireResourceSnapshot": true,
          "name": "Kiểm tra và chấp thuận chia sẻ",
          "steps": [
            {
              "key": "step_check_share",
              "name": "Kiểm tra chất lượng và chấp thuận Shared",
              "order": 1,
              "mode": "SERIAL",
              "approverRoles": [
                "manager",
                "owner"
              ],
              "requiredApprovals": 1,
              "slaHours": 24,
              "allowDelegation": true,
              "restrictToTaskTeam": true
            }
          ],
          "slaHours": 24
        },
        {
          "key": "iso_publish_approval",
          "preventSelfApproval": true,
          "requireResourceSnapshot": true,
          "name": "Cho phép phát hành và chấp nhận thông tin",
          "steps": [
            {
              "key": "step_review",
              "name": "Lead appointed party authorization",
              "order": 1,
              "mode": "SERIAL",
              "approverRoles": [
                "manager",
                "owner"
              ],
              "requiredApprovals": 1,
              "slaHours": 24,
              "allowDelegation": true,
              "approverInformationRoles": [
                "LEAD_APPOINTED_PARTY"
              ]
            },
            {
              "key": "step_approve",
              "name": "Appointing party acceptance",
              "order": 2,
              "mode": "SERIAL",
              "approverRoles": [
                "manager",
                "owner"
              ],
              "requiredApprovals": 1,
              "slaHours": 48,
              "allowDelegation": true,
              "approverInformationRoles": [
                "APPOINTING_PARTY"
              ]
            }
          ],
          "slaHours": 72
        }
      ]
    }
  },
  {
    "key": "vn_construction_qd258",
    "name": "CDE xây dựng Việt Nam — TCVN 14177",
    "description": "CDE nhiều bên theo TCVN 14177-1/-2:2024: nhóm tạo lập kiểm tra chia sẻ, bên được giao nhiệm vụ chủ trì cho phép phát hành, bên giao nhiệm vụ chấp nhận. Phân công theo tổ chức; quy ước mã/tên theo dự án.",
    "semver": "2.1.0",
    "isSystem": true,
    "schema": {
      "i18n": {
        "defaultLocale": "vi-VN",
        "entries": {
          "metadataSchema.project_code.label": {
            "source": "Project Code",
            "translations": {
              "en": "Project code",
              "vi-VN": "Mã dự án",
              "ru": "Код проекта",
              "zh-CN": "项目代码"
            }
          },
          "metadataSchema.originator.label": {
            "source": "Originator",
            "translations": {
              "en": "Originator",
              "vi-VN": "Đơn vị tạo lập",
              "ru": "Организация-автор",
              "zh-CN": "编制单位"
            }
          },
          "metadataSchema.volume_system.label": {
            "source": "Volume / System",
            "translations": {
              "en": "Volume / System",
              "vi-VN": "Phân khu / Hệ thống",
              "ru": "Зона / Система",
              "zh-CN": "分区 / 系统"
            }
          },
          "metadataSchema.level_location.label": {
            "source": "Level / Location",
            "translations": {
              "en": "Level / Location",
              "vi-VN": "Tầng / Vị trí",
              "ru": "Уровень / Расположение",
              "zh-CN": "楼层 / 位置"
            }
          },
          "metadataSchema.document_type.label": {
            "source": "Document Type",
            "translations": {
              "en": "Document type",
              "vi-VN": "Loại tài liệu",
              "ru": "Тип документа",
              "zh-CN": "文件类型"
            }
          },
          "metadataSchema.discipline.label": {
            "source": "Discipline / Role",
            "translations": {
              "en": "Discipline / Role",
              "vi-VN": "Bộ môn / Vai trò",
              "ru": "Дисциплина / Роль",
              "zh-CN": "专业 / 角色"
            }
          },
          "metadataSchema.sequence_number.label": {
            "source": "Sequence Number",
            "translations": {
              "en": "Sequence number",
              "vi-VN": "Số thứ tự",
              "ru": "Порядковый номер",
              "zh-CN": "序号"
            }
          },
          "metadataSchema.suitability.label": {
            "source": "Suitability",
            "translations": {
              "en": "Suitability",
              "vi-VN": "Mục đích sử dụng",
              "ru": "Назначение информации",
              "zh-CN": "信息用途"
            }
          },
          "metadataSchema.revision.label": {
            "source": "Revision",
            "translations": {
              "en": "Revision",
              "vi-VN": "Lần sửa đổi",
              "ru": "Редакция",
              "zh-CN": "修订版"
            }
          },
          "metadataSchema.classification.label": {
            "source": "Mã phân loại",
            "translations": {
              "en": "Classification code",
              "vi-VN": "Mã phân loại",
              "ru": "Код классификации",
              "zh-CN": "分类代码"
            }
          },
          "metadataSchema.classification_system.label": {
            "source": "Hệ thống phân loại",
            "translations": {
              "en": "Classification system",
              "vi-VN": "Hệ thống phân loại",
              "ru": "Система классификации",
              "zh-CN": "分类体系"
            }
          },
          "metadataSchema.title.label": {
            "source": "Tiêu đề thông tin",
            "translations": {
              "en": "Information title",
              "vi-VN": "Tiêu đề thông tin",
              "ru": "Название информации",
              "zh-CN": "信息标题"
            }
          },
          "metadataSchema.task_team.label": {
            "source": "Nhóm tạo lập thông tin",
            "translations": {
              "en": "Task team",
              "vi-VN": "Nhóm tạo lập thông tin",
              "ru": "Рабочая группа",
              "zh-CN": "任务团队"
            }
          },
          "metadataSchema.contract_package.label": {
            "source": "Gói thầu",
            "translations": {
              "en": "Contract package",
              "vi-VN": "Gói thầu",
              "ru": "Пакет контракта",
              "zh-CN": "合同包"
            }
          },
          "metadataSchema.description.label": {
            "source": "Mô tả",
            "translations": {
              "en": "Description",
              "vi-VN": "Mô tả",
              "ru": "Описание",
              "zh-CN": "描述"
            }
          },
          "metadataSchema.security_classification.label": {
            "source": "Mức độ nhạy cảm",
            "translations": {
              "en": "Security classification",
              "vi-VN": "Mức độ nhạy cảm",
              "ru": "Классификация безопасности",
              "zh-CN": "安全分类"
            }
          },
          "metadataSchema.delivery_milestone.label": {
            "source": "Mốc giao nộp",
            "translations": {
              "en": "Delivery milestone",
              "vi-VN": "Mốc giao nộp",
              "ru": "Этап передачи",
              "zh-CN": "交付里程碑"
            }
          },
          "metadataSchema.planned_delivery_date.label": {
            "source": "Ngày dự kiến giao nộp",
            "translations": {
              "en": "Planned delivery date",
              "vi-VN": "Ngày dự kiến giao nộp",
              "ru": "Плановая дата передачи",
              "zh-CN": "计划交付日期"
            }
          },
          "metadataSchema.information_requirement.label": {
            "source": "Tham chiếu yêu cầu thông tin",
            "translations": {
              "en": "Information requirement reference",
              "vi-VN": "Tham chiếu yêu cầu thông tin",
              "ru": "Ссылка на требования к информации",
              "zh-CN": "信息要求引用"
            }
          },
          "metadataSchema.level_of_information_need.label": {
            "source": "Mức độ nhu cầu thông tin",
            "translations": {
              "en": "Level of information need",
              "vi-VN": "Mức độ nhu cầu thông tin",
              "ru": "Уровень информационной потребности",
              "zh-CN": "信息需求等级"
            }
          },
          "metadataSchema.asset_identifier.label": {
            "source": "Mã tài sản",
            "translations": {
              "en": "Asset identifier",
              "vi-VN": "Mã tài sản",
              "ru": "Идентификатор актива",
              "zh-CN": "资产标识符"
            }
          },
          "metadataSchema.handover_package.label": {
            "source": "Gói bàn giao",
            "translations": {
              "en": "Handover package",
              "vi-VN": "Gói bàn giao",
              "ru": "Пакет передачи",
              "zh-CN": "移交包"
            }
          },
          "metadataSchema.project_code.aiHint": {
            "source": "Mã dự án (2-6 ký tự)",
            "translations": {
              "en": "Project code (2–6 characters)",
              "vi-VN": "Mã dự án (2–6 ký tự)",
              "ru": "Код проекта (2–6 символов)",
              "zh-CN": "项目代码（2–6 个字符）"
            }
          },
          "metadataSchema.originator.aiHint": {
            "source": "Mã tác giả/công ty (2-6 ký tự)",
            "translations": {
              "en": "Author / company code (2–6 characters)",
              "vi-VN": "Mã tác giả / đơn vị (2–6 ký tự)",
              "ru": "Код автора / организации (2–6 символов)",
              "zh-CN": "作者 / 单位代码（2–6 个字符）"
            }
          },
          "metadataSchema.suitability.aiHint": {
            "source": "Mã mục đích sử dụng theo quy ước dự án; không thay thế trạng thái CDE.",
            "translations": {
              "en": "Purpose code defined by the project; it does not replace the CDE state.",
              "vi-VN": "Mã mục đích sử dụng theo quy ước dự án; không thay thế trạng thái CDE.",
              "ru": "Код назначения по правилам проекта; он не заменяет состояние CDE.",
              "zh-CN": "按项目约定定义的用途代码；不替代 CDE 状态。"
            }
          },
          "metadataSchema.classification_system.aiHint": {
            "source": "Ví dụ Uniclass hoặc hệ thống phân loại được dự án phê duyệt.",
            "translations": {
              "en": "For example, Uniclass or a classification system approved by the project.",
              "vi-VN": "Ví dụ Uniclass hoặc hệ thống phân loại được dự án phê duyệt.",
              "ru": "Например, Uniclass или система классификации, утверждённая для проекта.",
              "zh-CN": "例如 Uniclass 或项目批准的分类体系。"
            }
          },
          "metadataSchema.security_classification.aiHint": {
            "source": "Nhãn phân loại; quyền truy cập phải được thiết lập qua ACL.",
            "translations": {
              "en": "Classification label; configure access permissions through ACL.",
              "vi-VN": "Nhãn phân loại; quyền truy cập được thiết lập qua danh sách kiểm soát truy cập (ACL).",
              "ru": "Метка классификации; права доступа задаются через ACL.",
              "zh-CN": "分类标签；请通过访问控制列表（ACL）配置访问权限。"
            }
          },
          "metadataSchema.security_classification.options.public": {
            "source": "public",
            "translations": {
              "en": "Public",
              "vi-VN": "Công khai",
              "ru": "Общедоступно",
              "zh-CN": "公开"
            }
          },
          "metadataSchema.security_classification.options.internal": {
            "source": "internal",
            "translations": {
              "en": "Internal",
              "vi-VN": "Nội bộ",
              "ru": "Внутренний доступ",
              "zh-CN": "内部"
            }
          },
          "metadataSchema.security_classification.options.confidential": {
            "source": "confidential",
            "translations": {
              "en": "Confidential",
              "vi-VN": "Bảo mật",
              "ru": "Конфиденциально",
              "zh-CN": "保密"
            }
          },
          "metadataSchema.security_classification.options.restricted": {
            "source": "restricted",
            "translations": {
              "en": "Restricted",
              "vi-VN": "Hạn chế",
              "ru": "Ограниченный доступ",
              "zh-CN": "受限"
            }
          },
          "validationRules.iso_naming.label": {
            "source": "Project information container naming profile",
            "translations": {
              "en": "Project information container naming profile",
              "vi-VN": "Quy tắc đặt tên hồ sơ thông tin của dự án",
              "ru": "Правила именования информационных контейнеров проекта",
              "zh-CN": "项目信息容器命名规则"
            }
          },
          "validationRules.iso_extension.label": {
            "source": "Allowed engineering extensions",
            "translations": {
              "en": "Allowed engineering extensions",
              "vi-VN": "Định dạng hồ sơ kỹ thuật được phép",
              "ru": "Разрешённые форматы инженерных файлов",
              "zh-CN": "允许的工程文件格式"
            }
          },
          "validationRules.iso_naming.message": {
            "source": "Tên file phải gồm 7 trường: [Dự án]-[Tác giả]-[Khu vực]-[Tầng]-[Loại]-[Bộ môn]-[Số thứ tự].ext (Ví dụ: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
            "translations": {
              "en": "File names must contain 7 fields: [Project]-[Originator]-[Volume]-[Level]-[Type]-[Discipline]-[Sequence].ext (example: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
              "vi-VN": "Tên tệp gồm 7 trường: [Dự án]-[Đơn vị]-[Phân khu]-[Tầng]-[Loại]-[Bộ môn]-[Số thứ tự].ext (ví dụ: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
              "ru": "Имя файла должно содержать 7 полей: [Проект]-[Автор]-[Зона]-[Уровень]-[Тип]-[Дисциплина]-[Номер].ext (пример: TEST-DSE-ZZ-00-DR-Z-0001.pdf)",
              "zh-CN": "文件名须包含 7 个字段：[项目]-[编制单位]-[分区]-[楼层]-[类型]-[专业]-[序号].ext（示例：TEST-DSE-ZZ-00-DR-Z-0001.pdf）"
            }
          },
          "validationRules.iso_naming.namingFields.project.label": {
            "source": "Dự án (Project)",
            "translations": {
              "en": "Project",
              "vi-VN": "Dự án",
              "ru": "Проект",
              "zh-CN": "项目"
            }
          },
          "validationRules.iso_naming.namingFields.originator.label": {
            "source": "Đơn vị (Originator)",
            "translations": {
              "en": "Originator",
              "vi-VN": "Đơn vị tạo lập",
              "ru": "Организация-автор",
              "zh-CN": "编制单位"
            }
          },
          "validationRules.iso_naming.namingFields.volume.label": {
            "source": "Phân khu (Volume / System)",
            "translations": {
              "en": "Volume / System",
              "vi-VN": "Phân khu / Hệ thống",
              "ru": "Зона / Система",
              "zh-CN": "分区 / 系统"
            }
          },
          "validationRules.iso_naming.namingFields.level.label": {
            "source": "Tầng (Level / Location)",
            "translations": {
              "en": "Level / Location",
              "vi-VN": "Tầng / Vị trí",
              "ru": "Уровень / Расположение",
              "zh-CN": "楼层 / 位置"
            }
          },
          "validationRules.iso_naming.namingFields.documentType.label": {
            "source": "Loại tài liệu (Type)",
            "translations": {
              "en": "Document type",
              "vi-VN": "Loại tài liệu",
              "ru": "Тип документа",
              "zh-CN": "文件类型"
            }
          },
          "validationRules.iso_naming.namingFields.discipline.label": {
            "source": "Bộ môn (Role)",
            "translations": {
              "en": "Discipline",
              "vi-VN": "Bộ môn",
              "ru": "Дисциплина",
              "zh-CN": "专业"
            }
          },
          "validationRules.iso_naming.namingFields.sequence.label": {
            "source": "Số thứ tự (Number)",
            "translations": {
              "en": "Sequence number",
              "vi-VN": "Số thứ tự",
              "ru": "Порядковый номер",
              "zh-CN": "序号"
            }
          },
          "uiModules.rfis.label": {
            "source": "rfis",
            "translations": {
              "en": "Requests for information (RFI)",
              "vi-VN": "Yêu cầu thông tin (RFI)",
              "ru": "Запросы информации (RFI)",
              "zh-CN": "信息请求（RFI）"
            }
          },
          "description": {
            "source": "CDE nhiều bên theo TCVN 14177-1/-2:2024: nhóm tạo lập kiểm tra chia sẻ, bên được giao nhiệm vụ chủ trì cho phép phát hành, bên giao nhiệm vụ chấp nhận. Phân công theo tổ chức; quy ước mã/tên theo dự án.",
            "translations": {
              "en": "TCVN 14177-1/-2:2024: multi-party information management, task-team sharing review, lead appointed party authorization, appointing party acceptance, TIDP/MIDP and handover. Agree project conventions and appointments. This template is not compliance certification.",
              "vi-VN": "TCVN 14177-1/-2:2024: quản lý thông tin nhiều bên, nhóm tạo lập kiểm tra chia sẻ, bên chủ trì cho phép phát hành, bên giao nhiệm vụ chấp nhận, TIDP/MIDP và bàn giao. Thống nhất quy ước và phân công theo dự án. Mẫu không phải chứng nhận tuân thủ.",
              "ru": "TCVN 14177-1/-2:2024: управление информацией нескольких сторон, проверка рабочей группой, разрешение ведущей назначенной стороны, принятие назначающей стороной, TIDP/MIDP и передача. Согласуйте правила и назначения проекта. Шаблон не является сертификатом соответствия.",
              "zh-CN": "TCVN 14177-1/-2:2024：多方信息管理、任务团队共享审核、牵头受委任方授权、委任方接受、TIDP/MIDP 及移交。请约定项目规则和职责。本模板不代表合规认证。"
            }
          },
          "lifecycleStates.wip.name": {
            "source": "WIP",
            "translations": {
              "en": "Working information",
              "vi-VN": "Đang thực hiện (WIP)",
              "ru": "В работе (WIP)",
              "zh-CN": "工作中（WIP）"
            }
          },
          "lifecycleStates.shared.name": {
            "source": "Shared",
            "translations": {
              "en": "Shared information",
              "vi-VN": "Đã chia sẻ (Shared)",
              "ru": "Общая информация (Shared)",
              "zh-CN": "已共享（Shared）"
            }
          },
          "lifecycleStates.published.name": {
            "source": "Published",
            "translations": {
              "en": "Published information",
              "vi-VN": "Đã phát hành (Published)",
              "ru": "Опубликовано (Published)",
              "zh-CN": "已发布（Published）"
            }
          },
          "lifecycleStates.archived.name": {
            "source": "Archived",
            "translations": {
              "en": "Archived information",
              "vi-VN": "Đã lưu trữ (Archived)",
              "ru": "В архиве (Archived)",
              "zh-CN": "已归档（Archived）"
            }
          },
          "approvalWorkflows.iso_share_approval.name": {
            "source": "Kiểm tra và chấp thuận chia sẻ",
            "translations": {
              "en": "Information check and sharing approval",
              "vi-VN": "Kiểm tra và chấp thuận chia sẻ",
              "ru": "Проверка информации и согласование обмена",
              "zh-CN": "信息检查与共享审批"
            }
          },
          "approvalWorkflows.iso_publish_approval.name": {
            "source": "Cho phép phát hành và chấp nhận thông tin",
            "translations": {
              "en": "Authorization and acceptance for publication",
              "vi-VN": "Cho phép phát hành và chấp nhận thông tin",
              "ru": "Разрешение публикации и приёмка информации",
              "zh-CN": "发布授权与信息验收"
            }
          },
          "approvalWorkflows.iso_share_approval.steps.step_check_share.name": {
            "source": "Kiểm tra chất lượng và chấp thuận Shared",
            "translations": {
              "en": "Quality check and approval for Shared",
              "vi-VN": "Kiểm tra chất lượng và chấp thuận chia sẻ",
              "ru": "Проверка качества и согласование обмена",
              "zh-CN": "质量检查与共享审批"
            }
          },
          "approvalWorkflows.iso_publish_approval.steps.step_review.name": {
            "source": "Lead appointed party authorization",
            "translations": {
              "en": "Lead appointed party authorization",
              "vi-VN": "Bên được chỉ định chính cho phép phát hành",
              "ru": "Разрешение ведущей назначенной стороны",
              "zh-CN": "主要受委托方授权"
            }
          },
          "approvalWorkflows.iso_publish_approval.steps.step_approve.name": {
            "source": "Appointing party acceptance",
            "translations": {
              "en": "Appointing party acceptance",
              "vi-VN": "Bên chỉ định chấp nhận thông tin",
              "ru": "Приёмка назначающей стороной",
              "zh-CN": "委托方验收"
            }
          },
          "uiModules.documents.label": {
            "source": "documents",
            "translations": {
              "en": "Documents",
              "vi-VN": "Tài liệu",
              "ru": "Документы",
              "zh-CN": "文档"
            }
          },
          "uiModules.drawings.label": {
            "source": "drawings",
            "translations": {
              "en": "Technical Drawings",
              "vi-VN": "Bản vẽ kỹ thuật",
              "ru": "Технические чертежи",
              "zh-CN": "工程图纸"
            }
          },
          "uiModules.models.label": {
            "source": "models",
            "translations": {
              "en": "3D / BIM Models",
              "vi-VN": "Mô hình 3D / BIM",
              "ru": "3D / BIM Модели",
              "zh-CN": "三维 / BIM 模型"
            }
          },
          "uiModules.transmittals.label": {
            "source": "transmittals",
            "translations": {
              "en": "Transmittals",
              "vi-VN": "Công văn & Tài liệu",
              "ru": "Трансмитталы",
              "zh-CN": "电子图档交接单"
            }
          },
          "uiModules.logs.label": {
            "source": "logs",
            "translations": {
              "en": "Audit Log",
              "vi-VN": "Nhật ký thao tác",
              "ru": "Журнал аудита",
              "zh-CN": "审计日志"
            }
          },
          "name": {
            "source": "CDE xây dựng Việt Nam — TCVN 14177",
            "translations": {
              "en": "Vietnam construction CDE — TCVN 14177",
              "vi-VN": "CDE xây dựng Việt Nam — TCVN 14177",
              "ru": "Строительная CDE Вьетнама — TCVN 14177",
              "zh-CN": "越南施工通用数据环境 — TCVN 14177"
            }
          },
          "metadataSchema.suitability.options.S0": {
            "source": "S0",
            "translations": {
              "vi-VN": "S0 — Chưa được chia sẻ",
              "en": "S0 — Work in progress",
              "ru": "S0 — В работе",
              "zh-CN": "S0 — 进行中"
            }
          },
          "metadataSchema.suitability.options.S1": {
            "source": "S1",
            "translations": {
              "vi-VN": "S1 — Phối hợp",
              "en": "S1 — Coordination",
              "ru": "S1 — Координация",
              "zh-CN": "S1 — 协调"
            }
          },
          "metadataSchema.suitability.options.S2": {
            "source": "S2",
            "translations": {
              "vi-VN": "S2 — Tham khảo thông tin",
              "en": "S2 — Information",
              "ru": "S2 — Для информации",
              "zh-CN": "S2 — 供参考"
            }
          },
          "metadataSchema.suitability.options.S3": {
            "source": "S3",
            "translations": {
              "vi-VN": "S3 — Rà soát và góp ý",
              "en": "S3 — Review and comment",
              "ru": "S3 — Проверка и комментарии",
              "zh-CN": "S3 — 审查与意见"
            }
          },
          "metadataSchema.suitability.options.S4": {
            "source": "S4",
            "translations": {
              "vi-VN": "S4 — Chấp thuận giai đoạn",
              "en": "S4 — Stage approval",
              "ru": "S4 — Согласование этапа",
              "zh-CN": "S4 — 阶段批准"
            }
          },
          "metadataSchema.suitability.options.S6": {
            "source": "S6",
            "translations": {
              "vi-VN": "S6 — Cho phép mô hình thông tin",
              "en": "S6 — Information model authorization",
              "ru": "S6 — Разрешение информационной модели",
              "zh-CN": "S6 — 信息模型授权"
            }
          },
          "metadataSchema.suitability.options.A1": {
            "source": "A1",
            "translations": {
              "vi-VN": "A1 — Đã chấp nhận cho giai đoạn 1",
              "en": "A1 — Accepted for stage 1",
              "ru": "A1 — Принято для этапа 1",
              "zh-CN": "A1 — 已接受用于阶段 1"
            }
          },
          "metadataSchema.suitability.options.A2": {
            "source": "A2",
            "translations": {
              "vi-VN": "A2 — Đã chấp nhận cho giai đoạn 2",
              "en": "A2 — Accepted for stage 2",
              "ru": "A2 — Принято для этапа 2",
              "zh-CN": "A2 — 已接受用于阶段 2"
            }
          },
          "metadataSchema.suitability.options.A3": {
            "source": "A3",
            "translations": {
              "vi-VN": "A3 — Đã chấp nhận cho giai đoạn 3",
              "en": "A3 — Accepted for stage 3",
              "ru": "A3 — Принято для этапа 3",
              "zh-CN": "A3 — 已接受用于阶段 3"
            }
          },
          "metadataSchema.suitability.options.A4": {
            "source": "A4",
            "translations": {
              "vi-VN": "A4 — Đã chấp nhận cho giai đoạn 4",
              "en": "A4 — Accepted for stage 4",
              "ru": "A4 — Принято для этапа 4",
              "zh-CN": "A4 — 已接受用于阶段 4"
            }
          },
          "metadataSchema.suitability.options.CR": {
            "source": "CR",
            "translations": {
              "vi-VN": "CR — Hồ sơ hoàn thành theo quy ước dự án",
              "en": "CR — As-constructed record (project convention)",
              "ru": "CR — Исполнительная документация (правило проекта)",
              "zh-CN": "CR — 竣工记录（项目约定）"
            }
          }
        }
      },
      "informationManagement": {
        "revision": 2,
        "enabled": true,
        "workingState": "wip",
        "releaseStates": [
          "shared",
          "published"
        ],
        "deliveryPlanning": true,
        "handover": true,
        "requireRegisteredTeams": true,
        "restrictWipToTaskTeam": true
      },
      "uiModules": [
        {
          "key": "documents",
          "enabled": true
        },
        {
          "key": "drawings",
          "enabled": true
        },
        {
          "key": "models",
          "enabled": true
        },
        {
          "key": "transmittals",
          "enabled": true
        },
        {
          "key": "rfis",
          "enabled": true
        },
        {
          "key": "logs",
          "enabled": true
        }
      ],
      "lifecycleStates": {
        "states": [
          {
            "key": "wip",
            "name": "WIP",
            "color": "#FF9800",
            "allowedRoles": [
              "editor",
              "contributor",
              "manager",
              "owner"
            ]
          },
          {
            "key": "shared",
            "name": "Shared",
            "color": "#2196F3",
            "allowedRoles": [
              "editor",
              "manager",
              "owner"
            ]
          },
          {
            "key": "published",
            "name": "Published",
            "color": "#4CAF50",
            "allowedRoles": [
              "manager",
              "owner"
            ],
            "readOnly": true
          },
          {
            "key": "archived",
            "name": "Archived",
            "color": "#9E9E9E",
            "allowedRoles": [
              "owner"
            ],
            "readOnly": true
          }
        ],
        "transitions": [
          {
            "from": "wip",
            "to": "shared",
            "guards": [
              {
                "type": "metadata_required",
                "config": {
                  "keys": [
                    "hang_muc",
                    "giai_doan"
                  ]
                }
              },
              {
                "type": "metadata_required",
                "config": {
                  "keys": [
                    "project_code",
                    "originator",
                    "volume_system",
                    "level_location",
                    "document_type",
                    "discipline",
                    "sequence_number",
                    "suitability",
                    "revision",
                    "classification",
                    "classification_system",
                    "title",
                    "task_team",
                    "contract_package"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "suitability",
                  "values": [
                    "S1",
                    "S2",
                    "S3",
                    "S4",
                    "S6"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "revision",
                  "pattern": "^P\\d{2}(\\.\\d{2})?$"
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "sequence_number",
                  "pattern": "^\\d{4,6}$"
                }
              },
              {
                "type": "approval_complete",
                "config": {
                  "workflowKey": "iso_share_approval"
                }
              }
            ],
            "actions": [],
            "slaHours": 24
          },
          {
            "from": "shared",
            "to": "published",
            "guards": [
              {
                "type": "metadata_required",
                "config": {
                  "keys": [
                    "hang_muc",
                    "giai_doan"
                  ]
                }
              },
              {
                "type": "metadata_required",
                "config": {
                  "keys": [
                    "project_code",
                    "originator",
                    "volume_system",
                    "level_location",
                    "document_type",
                    "discipline",
                    "sequence_number",
                    "suitability",
                    "revision",
                    "classification",
                    "classification_system",
                    "title",
                    "task_team",
                    "contract_package"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "suitability",
                  "values": [
                    "A1",
                    "A2",
                    "A3",
                    "A4",
                    "CR"
                  ]
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "revision",
                  "pattern": "^C\\d{2}$"
                }
              },
              {
                "type": "metadata_value",
                "config": {
                  "key": "sequence_number",
                  "pattern": "^\\d{4,6}$"
                }
              },
              {
                "type": "approval_complete",
                "config": {
                  "workflowKey": "iso_publish_approval"
                }
              }
            ],
            "actions": [],
            "slaHours": 72
          },
          {
            "from": "published",
            "to": "archived",
            "guards": [],
            "actions": []
          },
          {
            "from": "shared",
            "to": "wip",
            "guards": [
              {
                "type": "reason_required",
                "config": {}
              }
            ],
            "actions": []
          },
          {
            "from": "published",
            "to": "wip",
            "guards": [
              {
                "type": "role",
                "config": {
                  "roles": [
                    "owner",
                    "manager",
                    "workspace_admin"
                  ]
                }
              },
              {
                "type": "reason_required",
                "config": {}
              }
            ],
            "actions": []
          }
        ]
      },
      "metadataSchema": [
        {
          "key": "project_code",
          "label": "Project Code",
          "type": "text",
          "required": true,
          "aiHint": "Mã dự án (2-6 ký tự)"
        },
        {
          "key": "originator",
          "label": "Originator",
          "type": "text",
          "required": true,
          "aiHint": "Mã tác giả/công ty (2-6 ký tự)"
        },
        {
          "key": "volume_system",
          "label": "Volume / System",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "ZZ"
          }
        },
        {
          "key": "level_location",
          "label": "Level / Location",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "00"
          }
        },
        {
          "key": "document_type",
          "label": "Document Type",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "DR"
          }
        },
        {
          "key": "discipline",
          "label": "Discipline / Role",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "Z"
          }
        },
        {
          "key": "sequence_number",
          "label": "Sequence Number",
          "type": "text",
          "required": true,
          "config": {
            "pattern": "^\\d{4,6}$"
          }
        },
        {
          "key": "suitability",
          "label": "Suitability",
          "type": "select",
          "required": true,
          "config": {
            "defaultValue": "S0",
            "options": [
              "S0",
              "S1",
              "S2",
              "S3",
              "S4",
              "S6",
              "A1",
              "A2",
              "A3",
              "A4",
              "CR"
            ]
          },
          "aiHint": "Mã mục đích sử dụng theo quy ước dự án; không thay thế trạng thái CDE."
        },
        {
          "key": "revision",
          "label": "Revision",
          "type": "text",
          "required": true,
          "config": {
            "defaultValue": "P01.01",
            "pattern": "^(P\\d{2}(\\.\\d{2})?|C\\d{2})$"
          }
        },
        {
          "key": "classification",
          "label": "Mã phân loại",
          "type": "text",
          "required": true
        },
        {
          "key": "classification_system",
          "label": "Hệ thống phân loại",
          "type": "text",
          "required": true,
          "aiHint": "Ví dụ Uniclass hoặc hệ thống phân loại được dự án phê duyệt."
        },
        {
          "key": "title",
          "label": "Tiêu đề thông tin",
          "type": "text",
          "required": true
        },
        {
          "key": "task_team",
          "label": "Nhóm tạo lập thông tin",
          "type": "text",
          "required": true
        },
        {
          "key": "contract_package",
          "label": "Gói thầu",
          "type": "text",
          "required": true
        },
        {
          "key": "description",
          "label": "Mô tả",
          "type": "text",
          "required": false
        },
        {
          "key": "security_classification",
          "label": "Mức độ nhạy cảm",
          "type": "select",
          "required": false,
          "config": {
            "options": [
              "public",
              "internal",
              "confidential",
              "restricted"
            ]
          },
          "aiHint": "Nhãn phân loại; quyền truy cập phải được thiết lập qua ACL."
        },
        {
          "key": "delivery_milestone",
          "label": "Mốc giao nộp",
          "type": "text",
          "required": false
        },
        {
          "key": "planned_delivery_date",
          "label": "Ngày dự kiến giao nộp",
          "type": "date",
          "required": false
        },
        {
          "key": "information_requirement",
          "label": "Tham chiếu yêu cầu thông tin",
          "type": "text",
          "required": false
        },
        {
          "key": "level_of_information_need",
          "label": "Mức độ nhu cầu thông tin",
          "type": "text",
          "required": false
        },
        {
          "key": "asset_identifier",
          "label": "Mã tài sản",
          "type": "text",
          "required": false
        },
        {
          "key": "handover_package",
          "label": "Gói bàn giao",
          "type": "text",
          "required": false
        },
        {
          "key": "hang_muc",
          "label": "Hạng mục công trình",
          "type": "text",
          "required": true
        },
        {
          "key": "giai_doan",
          "label": "Giai đoạn thực hiện",
          "type": "select",
          "required": true,
          "config": {
            "options": [
              "Thiết kế",
              "Thi công",
              "Hoàn công",
              "Vận hành"
            ]
          }
        },
        {
          "key": "bien_ban_nghiem_thu",
          "label": "Tham chiếu biên bản nghiệm thu",
          "type": "file_ref",
          "required": false
        },
        {
          "key": "ma_hop_dong",
          "label": "Số hợp đồng",
          "type": "text",
          "required": false
        }
      ],
      "validationRules": [
        {
          "key": "iso_naming",
          "label": "Quy ước tên hồ sơ của dự án",
          "kind": "naming",
          "severity": "BLOCK",
          "pattern": "^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{1,2}-\\d{4,6}\\.\\w+$",
          "config": {
            "metadataPattern": "^([A-Z0-9]{2,6})-([A-Z0-9]{2,6})-([A-Z0-9]{2})-([A-Z0-9]{2})-([A-Z0-9]{2})-([A-Z0-9]{1,2})-(\\d{4,6})\\.\\w+$",
            "metadataFields": [
              "project_code",
              "originator",
              "volume_system",
              "level_location",
              "document_type",
              "discipline",
              "sequence_number"
            ],
            "namingFields": [
              {
                "key": "project",
                "label": "Dự án (Project)",
                "defaultValue": "TEST",
                "uppercase": true
              },
              {
                "key": "originator",
                "label": "Đơn vị (Originator)",
                "defaultValue": "DSE",
                "uppercase": true
              },
              {
                "key": "volume",
                "label": "Phân khu (Volume / System)",
                "defaultValue": "ZZ",
                "uppercase": true
              },
              {
                "key": "level",
                "label": "Tầng (Level / Location)",
                "defaultValue": "00",
                "uppercase": true
              },
              {
                "key": "documentType",
                "label": "Loại tài liệu (Type)",
                "defaultValue": "DR",
                "uppercase": true
              },
              {
                "key": "discipline",
                "label": "Bộ môn (Role)",
                "defaultValue": "Z",
                "uppercase": true
              },
              {
                "key": "sequence",
                "label": "Số thứ tự (Number)",
                "defaultValue": "0001"
              }
            ]
          },
          "message": "Tên file phải gồm 7 trường: [Dự án]-[Tác giả]-[Khu vực]-[Tầng]-[Loại]-[Bộ môn]-[Số thứ tự].ext (Ví dụ: TEST-DSE-ZZ-00-DR-Z-0001.pdf)"
        },
        {
          "key": "iso_extension",
          "label": "Allowed engineering extensions",
          "kind": "extension",
          "severity": "WARNING",
          "extensions": [
            "pdf",
            "dwg",
            "dxf",
            "ifc",
            "ifczip",
            "rvt",
            "rfa",
            "nwc",
            "nwd",
            "bcf",
            "bcfzip",
            "ids",
            "docx",
            "xlsx",
            "csv",
            "xml",
            "zip",
            "jpg",
            "jpeg",
            "png",
            "tif",
            "tiff",
            "e57",
            "las",
            "laz"
          ]
        }
      ],
      "approvalWorkflows": [
        {
          "key": "iso_share_approval",
          "preventSelfApproval": true,
          "requireResourceSnapshot": true,
          "name": "Kiểm tra và chấp thuận chia sẻ",
          "steps": [
            {
              "key": "step_check_share",
              "name": "Kiểm tra chất lượng và chấp thuận Shared",
              "order": 1,
              "mode": "SERIAL",
              "approverRoles": [
                "manager",
                "owner"
              ],
              "requiredApprovals": 1,
              "slaHours": 24,
              "allowDelegation": true,
              "restrictToTaskTeam": true
            }
          ],
          "slaHours": 24
        },
        {
          "key": "iso_publish_approval",
          "preventSelfApproval": true,
          "requireResourceSnapshot": true,
          "name": "Cho phép phát hành và chấp nhận thông tin",
          "steps": [
            {
              "key": "step_review",
              "name": "Lead appointed party authorization",
              "order": 1,
              "mode": "SERIAL",
              "approverRoles": [
                "manager",
                "owner"
              ],
              "requiredApprovals": 1,
              "slaHours": 24,
              "allowDelegation": true,
              "approverInformationRoles": [
                "LEAD_APPOINTED_PARTY"
              ]
            },
            {
              "key": "step_approve",
              "name": "Appointing party acceptance",
              "order": 2,
              "mode": "SERIAL",
              "approverRoles": [
                "manager",
                "owner"
              ],
              "requiredApprovals": 1,
              "slaHours": 48,
              "allowDelegation": true,
              "approverInformationRoles": [
                "APPOINTING_PARTY"
              ]
            }
          ],
          "slaHours": 72
        }
      ]
    }
  }
];
