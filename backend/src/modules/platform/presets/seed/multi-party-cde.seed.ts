import { deepCloneSchema } from '../preset-types';
import { ISO_19650_CDE_PRESET } from './iso-19650-cde.seed';
import { VN_CONSTRUCTION_CDE_PRESET, VN_CONSTRUCTION_CDE_PRESET_SCHEMA } from './vn-construction-cde.seed';

function multiPartySchema(source: typeof ISO_19650_CDE_PRESET.schema) {
  const schema = deepCloneSchema(source);
  schema.informationManagement!.requireRegisteredTeams = true;
  schema.informationManagement!.restrictWipToTaskTeam = true;
  for (const workflow of schema.approvalWorkflows) {
    for (const step of workflow.steps) {
      if (workflow.key === 'iso_share_approval') step.restrictToTaskTeam = true;
      else step.approverInformationRoles = step.order === 1 ? ['LEAD_APPOINTED_PARTY'] : ['APPOINTING_PARTY'];
      // Organizational responsibility is independent from administrative ownership.
      step.approverRoles = ['manager', 'owner'];
    }
  }
  return schema;
}

export const ISO_19650_MULTI_PARTY_PRESET = {
  ...ISO_19650_CDE_PRESET, semver: '2.1.0',
  description: 'Multi-party CDE: task-team sharing review, lead appointed party authorization and appointing party acceptance; immutable releases, information requirements, TIDP/MIDP and handover. Configure appointments and project conventions before use.',
  schema: multiPartySchema(ISO_19650_CDE_PRESET.schema),
};
export const VN_CONSTRUCTION_MULTI_PARTY_PRESET = {
  ...VN_CONSTRUCTION_CDE_PRESET, semver: '2.1.0',
  description: 'CDE nhiều bên theo TCVN 14177-1/-2:2024: nhóm tạo lập kiểm tra chia sẻ, bên được giao nhiệm vụ chủ trì cho phép phát hành, bên giao nhiệm vụ chấp nhận. Phân công theo tổ chức; quy ước mã/tên theo dự án.',
  schema: multiPartySchema(VN_CONSTRUCTION_CDE_PRESET_SCHEMA),
};

for (const preset of [ISO_19650_MULTI_PARTY_PRESET, VN_CONSTRUCTION_MULTI_PARTY_PRESET]) {
  const vn = preset.key === 'vn_construction_qd258';
  preset.schema.i18n!.entries.name = { source: preset.name, translations: {
    en: vn ? 'Vietnam construction CDE — TCVN 14177' : 'ISO 19650 CDE',
    'vi-VN': vn ? 'CDE xây dựng Việt Nam — TCVN 14177' : 'CDE theo ISO 19650',
    ru: vn ? 'Строительная CDE Вьетнама — TCVN 14177' : 'Среда общих данных — ISO 19650',
    'zh-CN': vn ? '越南施工通用数据环境 — TCVN 14177' : 'ISO 19650 通用数据环境',
  } };
  const standard = vn ? 'TCVN 14177-1/-2:2024' : 'ISO 19650-1/-2:2018';
  preset.schema.i18n!.entries.description = { source: preset.description, translations: {
    en: `${standard}: multi-party information management, task-team sharing review, lead appointed party authorization, appointing party acceptance, TIDP/MIDP and handover. Agree project conventions and appointments. This template is not compliance certification.`,
    'vi-VN': `${standard}: quản lý thông tin nhiều bên, nhóm tạo lập kiểm tra chia sẻ, bên chủ trì cho phép phát hành, bên giao nhiệm vụ chấp nhận, TIDP/MIDP và bàn giao. Thống nhất quy ước và phân công theo dự án. Mẫu không phải chứng nhận tuân thủ.`,
    ru: `${standard}: управление информацией нескольких сторон, проверка рабочей группой, разрешение ведущей назначенной стороны, принятие назначающей стороной, TIDP/MIDP и передача. Согласуйте правила и назначения проекта. Шаблон не является сертификатом соответствия.`,
    'zh-CN': `${standard}：多方信息管理、任务团队共享审核、牵头受委任方授权、委任方接受、TIDP/MIDP 及移交。请约定项目规则和职责。本模板不代表合规认证。`,
  } };
  const suitabilityLabels = {
    S0: ['Chưa được chia sẻ', 'Work in progress', 'В работе', '进行中'],
    S1: ['Phối hợp', 'Coordination', 'Координация', '协调'],
    S2: ['Tham khảo thông tin', 'Information', 'Для информации', '供参考'],
    S3: ['Rà soát và góp ý', 'Review and comment', 'Проверка и комментарии', '审查与意见'],
    S4: ['Chấp thuận giai đoạn', 'Stage approval', 'Согласование этапа', '阶段批准'],
    S6: ['Cho phép mô hình thông tin', 'Information model authorization', 'Разрешение информационной модели', '信息模型授权'],
    A1: ['Đã chấp nhận cho giai đoạn 1', 'Accepted for stage 1', 'Принято для этапа 1', '已接受用于阶段 1'],
    A2: ['Đã chấp nhận cho giai đoạn 2', 'Accepted for stage 2', 'Принято для этапа 2', '已接受用于阶段 2'],
    A3: ['Đã chấp nhận cho giai đoạn 3', 'Accepted for stage 3', 'Принято для этапа 3', '已接受用于阶段 3'],
    A4: ['Đã chấp nhận cho giai đoạn 4', 'Accepted for stage 4', 'Принято для этапа 4', '已接受用于阶段 4'],
    CR: ['Hồ sơ hoàn thành theo quy ước dự án', 'As-constructed record (project convention)', 'Исполнительная документация (правило проекта)', '竣工记录（项目约定）'],
  };
  for (const [code, labels] of Object.entries(suitabilityLabels)) preset.schema.i18n!.entries[`metadataSchema.suitability.options.${code}`] = {
    source: code, translations: Object.fromEntries(['vi-VN', 'en', 'ru', 'zh-CN'].map((locale, index) => [locale, `${code} — ${labels[index]}`])),
  };
}
