import type { PresetSchema } from '../preset-types';

export const VN_CONSTRUCTION_QD258_PRESET_SCHEMA: PresetSchema = {
  uiModules: [
    { key: 'documents', enabled: true },
    { key: 'drawings', enabled: true },
    { key: 'models', enabled: true },
    { key: 'transmittals', enabled: true },
    { key: 'rfis', enabled: false },
    { key: 'logs', enabled: true },
  ],
  lifecycleStates: {
    states: [
      { key: 'dang_lam', name: 'Đang làm', color: '#FF9800' },
      { key: 'cho_tvgs', name: 'Chờ TVGS duyệt', color: '#9C27B0' },
      { key: 'da_phat_hanh', name: 'Đã phát hành', color: '#4CAF50' },
      { key: 'da_luu_tru', name: 'Đã lưu trữ', color: '#9E9E9E' },
    ],
    transitions: [
      {
        from: 'dang_lam',
        to: 'cho_tvgs',
        guards: [{ type: 'metadata_required', config: { keys: ['hang_muc', 'goi_thau'] } }],
        actions: ['notify'],
        slaHours: 48,
      },
      {
        from: 'cho_tvgs',
        to: 'da_phat_hanh',
        guards: [{ type: 'approval_complete', config: {} }],
        actions: ['notify'],
        slaHours: 120,
      },
      { from: 'cho_tvgs', to: 'dang_lam', guards: [], actions: ['notify'] },
      { from: 'da_phat_hanh', to: 'da_luu_tru', guards: [], actions: [] },
    ],
  },
  metadataSchema: [
    { key: 'hang_muc', label: 'Hạng mục', type: 'text', required: true },
    { key: 'goi_thau', label: 'Gói thầu', type: 'text', required: true },
    { key: 'bien_ban_nghiem_thu', label: 'Biên bản nghiệm thu', type: 'file_ref', required: false },
    { key: 'ban_ve_hoan_cong', label: 'Bản vẽ hoàn công', type: 'checkbox', required: false },
    { key: 'ngay_phat_hanh', label: 'Ngày phát hành', type: 'date', required: false },
  ],
  validationRules: [
    {
      key: 'vn_extension',
      label: 'Cho phép đuôi file kỹ thuật',
      kind: 'extension',
      severity: 'WARNING',
      extensions: ['pdf', 'dwg', 'dxf', 'docx', 'xlsx', 'rvt'],
    },
  ],
  approvalWorkflows: [
    {
      key: 'vn_tvgs_approval',
      name: 'Duyệt TVGS',
      steps: [
        {
          key: 'step_tvgs',
          name: 'TVGS duyệt',
          order: 1,
          mode: 'SERIAL',
          approverRoles: ['manager'],
          requiredApprovals: 1,
          eSignRequired: true,
        },
      ],
      eSignHook: { provider: 'viettel_ca', config: {} },
      slaHours: 120,
    },
  ],
};

export const VN_CONSTRUCTION_QD258_PRESET = {
  key: 'vn_construction_qd258',
  name: 'Xây dựng VN — QĐ 258',
  description: 'Gói preset xây dựng Việt Nam với nhãn trường tiếng Việt.',
  semver: '1.0.0',
  isSystem: true,
  schema: VN_CONSTRUCTION_QD258_PRESET_SCHEMA,
} as const;
