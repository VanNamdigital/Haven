import type { PresetSchema } from '../preset-types';
import { ISO_19650_CDE_LOCALIZATION } from './iso-19650-cde.localization';

// Configurable project profile: seven-field names and S/P/C codes are
// examples based on UK practice, not universal ISO requirements.
const exchangeMetadataKeys = [
  'project_code', 'originator', 'volume_system', 'level_location',
  'document_type', 'discipline', 'sequence_number', 'suitability',
  'revision', 'classification', 'classification_system', 'title',
  'task_team', 'contract_package',
];
const sharedSuitability = ['S1', 'S2', 'S3', 'S4', 'S6'];
const publishedSuitability = ['A1', 'A2', 'A3', 'A4', 'CR'];

export const ISO_19650_CDE_PRESET_SCHEMA: PresetSchema = {
  i18n: ISO_19650_CDE_LOCALIZATION,
  informationManagement: { revision: 2, enabled: true, workingState: 'wip', releaseStates: ['shared', 'published'], deliveryPlanning: true, handover: true },
  uiModules: [
    { key: 'documents', enabled: true },
    { key: 'drawings', enabled: true },
    { key: 'models', enabled: true },
    { key: 'transmittals', enabled: true },
    { key: 'rfis', enabled: true },
    { key: 'logs', enabled: true },
  ],
  lifecycleStates: {
    states: [
      { key: 'wip', name: 'WIP', color: '#FF9800', allowedRoles: ['editor', 'contributor', 'manager', 'owner'] },
      { key: 'shared', name: 'Shared', color: '#2196F3', allowedRoles: ['editor', 'manager', 'owner'] },
      { key: 'published', name: 'Published', color: '#4CAF50', allowedRoles: ['manager', 'owner'], readOnly: true },
      { key: 'archived', name: 'Archived', color: '#9E9E9E', allowedRoles: ['owner'], readOnly: true },
    ],
    transitions: [
      {
        from: 'wip',
        to: 'shared',
        guards: [
          { type: 'metadata_required', config: { keys: exchangeMetadataKeys } },
          { type: 'metadata_value', config: { key: 'suitability', values: sharedSuitability } },
          { type: 'metadata_value', config: { key: 'revision', pattern: '^P\\d{2}(\\.\\d{2})?$' } },
          { type: 'metadata_value', config: { key: 'sequence_number', pattern: '^\\d{4,6}$' } },
          { type: 'approval_complete', config: { workflowKey: 'iso_share_approval' } },
        ],
        actions: [],
        slaHours: 24,
      },
      {
        from: 'shared',
        to: 'published',
        guards: [
          { type: 'metadata_required', config: { keys: exchangeMetadataKeys } },
          { type: 'metadata_value', config: { key: 'suitability', values: publishedSuitability } },
          { type: 'metadata_value', config: { key: 'revision', pattern: '^C\\d{2}$' } },
          { type: 'metadata_value', config: { key: 'sequence_number', pattern: '^\\d{4,6}$' } },
          { type: 'approval_complete', config: { workflowKey: 'iso_publish_approval' } },
        ],
        // Revision must be supplied before approval; runtime does not execute
        // the legacy increment_revision / notify action labels.
        actions: [],
        slaHours: 72,
      },
      { from: 'published', to: 'archived', guards: [], actions: [] },
      { from: 'shared', to: 'wip', guards: [{ type: 'reason_required', config: {} }], actions: [] },
      { from: 'published', to: 'wip', guards: [{ type: 'role', config: { roles: ['owner', 'manager', 'workspace_admin'] } }, { type: 'reason_required', config: {} }], actions: [] },
    ],
  },
  metadataSchema: [
    { key: 'project_code', label: 'Project Code', type: 'text', required: true, aiHint: 'Mã dự án (2-6 ký tự)' },
    { key: 'originator', label: 'Originator', type: 'text', required: true, aiHint: 'Mã tác giả/công ty (2-6 ký tự)' },
    { key: 'volume_system', label: 'Volume / System', type: 'text', required: true, config: { defaultValue: 'ZZ' } },
    { key: 'level_location', label: 'Level / Location', type: 'text', required: true, config: { defaultValue: '00' } },
    { key: 'document_type', label: 'Document Type', type: 'text', required: true, config: { defaultValue: 'DR' } },
    { key: 'discipline', label: 'Discipline / Role', type: 'text', required: true, config: { defaultValue: 'Z' } },
    { key: 'sequence_number', label: 'Sequence Number', type: 'text', required: true, config: { pattern: '^\\d{4,6}$' } },
    {
      key: 'suitability',
      label: 'Suitability',
      type: 'select',
      required: true,
      config: { defaultValue: 'S0', options: ['S0', ...sharedSuitability, ...publishedSuitability] },
      aiHint: 'Mã mục đích sử dụng theo quy ước dự án; không thay thế trạng thái CDE.',
    },
    {
      key: 'revision',
      label: 'Revision',
      type: 'text',
      required: true,
      config: { defaultValue: 'P01.01', pattern: '^(P\\d{2}(\\.\\d{2})?|C\\d{2})$' },
    },
    { key: 'classification', label: 'Mã phân loại', type: 'text', required: true },
    { key: 'classification_system', label: 'Hệ thống phân loại', type: 'text', required: true, aiHint: 'Ví dụ Uniclass hoặc hệ thống phân loại được dự án phê duyệt.' },
    { key: 'title', label: 'Tiêu đề thông tin', type: 'text', required: true },
    { key: 'task_team', label: 'Nhóm tạo lập thông tin', type: 'text', required: true },
    { key: 'contract_package', label: 'Gói thầu', type: 'text', required: true },
    { key: 'description', label: 'Mô tả', type: 'text', required: false },
    { key: 'security_classification', label: 'Mức độ nhạy cảm', type: 'select', required: false, config: { options: ['public', 'internal', 'confidential', 'restricted'] }, aiHint: 'Nhãn phân loại; quyền truy cập phải được thiết lập qua ACL.' },
    { key: 'delivery_milestone', label: 'Mốc giao nộp', type: 'text', required: false },
    { key: 'planned_delivery_date', label: 'Ngày dự kiến giao nộp', type: 'date', required: false },
    { key: 'information_requirement', label: 'Tham chiếu yêu cầu thông tin', type: 'text', required: false },
    { key: 'level_of_information_need', label: 'Mức độ nhu cầu thông tin', type: 'text', required: false },
    { key: 'asset_identifier', label: 'Mã tài sản', type: 'text', required: false },
    { key: 'handover_package', label: 'Gói bàn giao', type: 'text', required: false },
  ],
  validationRules: [
    {
      key: 'iso_naming',
      label: 'Project information container naming profile',
      kind: 'naming',
      severity: 'BLOCK',
      pattern: '^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{1,2}-\\d{4,6}\\.\\w+$',
      config: {
        metadataPattern: '^([A-Z0-9]{2,6})-([A-Z0-9]{2,6})-([A-Z0-9]{2})-([A-Z0-9]{2})-([A-Z0-9]{2})-([A-Z0-9]{1,2})-(\\d{4,6})\\.\\w+$',
        metadataFields: exchangeMetadataKeys.slice(0, 7),
        namingFields: [
          { key: 'project', label: 'Dự án (Project)', defaultValue: 'TEST', uppercase: true },
          { key: 'originator', label: 'Đơn vị (Originator)', defaultValue: 'DSE', uppercase: true },
          { key: 'volume', label: 'Phân khu (Volume / System)', defaultValue: 'ZZ', uppercase: true },
          { key: 'level', label: 'Tầng (Level / Location)', defaultValue: '00', uppercase: true },
          { key: 'documentType', label: 'Loại tài liệu (Type)', defaultValue: 'DR', uppercase: true },
          { key: 'discipline', label: 'Bộ môn (Role)', defaultValue: 'Z', uppercase: true },
          { key: 'sequence', label: 'Số thứ tự (Number)', defaultValue: '0001' },
        ],
      },
      message: 'Tên file phải gồm 7 trường: [Dự án]-[Tác giả]-[Khu vực]-[Tầng]-[Loại]-[Bộ môn]-[Số thứ tự].ext (Ví dụ: TEST-DSE-ZZ-00-DR-Z-0001.pdf)',
    },
    {
      key: 'iso_extension',
      label: 'Allowed engineering extensions',
      kind: 'extension',
      severity: 'WARNING',
      extensions: ['pdf', 'dwg', 'dxf', 'ifc', 'ifczip', 'rvt', 'rfa', 'nwc', 'nwd', 'bcf', 'bcfzip', 'ids', 'docx', 'xlsx', 'csv', 'xml', 'zip', 'jpg', 'jpeg', 'png', 'tif', 'tiff', 'e57', 'las', 'laz'],
    },
  ],
  approvalWorkflows: [
    {
      key: 'iso_share_approval',
      preventSelfApproval: true,
      requireResourceSnapshot: true,
      name: 'Kiểm tra và chấp thuận chia sẻ',
      steps: [
        { key: 'step_check_share', name: 'Kiểm tra chất lượng và chấp thuận Shared', order: 1, mode: 'SERIAL', approverRoles: ['manager'], requiredApprovals: 1, slaHours: 24, allowDelegation: true },
      ],
      slaHours: 24,
    },
    {
      key: 'iso_publish_approval',
      preventSelfApproval: true,
      requireResourceSnapshot: true,
      name: 'Cho phép phát hành và chấp nhận thông tin',
      steps: [
        { key: 'step_review', name: 'Lead appointed party authorization', order: 1, mode: 'SERIAL', approverRoles: ['manager'], requiredApprovals: 1, slaHours: 24, allowDelegation: true },
        {
          key: 'step_approve',
          name: 'Appointing party acceptance',
          order: 2,
          mode: 'SERIAL',
          approverRoles: ['owner'],
          requiredApprovals: 1,
          slaHours: 48,
          allowDelegation: true,
        },
      ],
      slaHours: 72,
    },
  ],
};

export const ISO_19650_CDE_PRESET = {
  key: 'iso_19650_cde',
  name: 'ISO 19650 CDE',
  description: 'CDE 2.0.0: immutable release history, snapshot-pinned approval, staged quorum, delegation and deadlines, information requirements, TIDP/MIDP, acceptance and native handover manifests. Project naming/status conventions remain configurable.',
  semver: '2.0.0',
  isSystem: true,
  schema: ISO_19650_CDE_PRESET_SCHEMA,
} as const;
