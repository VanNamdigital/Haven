// Frozen migration data: changing the live preset must not change historical migrations.
import type { PresetSchema } from '../../modules/platform/presets/preset-types';

export const ISO_19650_CDE_PRESET_SCHEMA: PresetSchema = {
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
      { key: 'published', name: 'Published', color: '#4CAF50', allowedRoles: ['manager', 'owner'] },
      { key: 'archived', name: 'Archived', color: '#9E9E9E', allowedRoles: ['owner'] },
    ],
    transitions: [
      {
        from: 'wip',
        to: 'shared',
        guards: [{ type: 'metadata_required', config: { keys: ['discipline', 'document_type'] } }],
        actions: ['notify'],
        slaHours: 24,
      },
      {
        from: 'shared',
        to: 'published',
        guards: [{ type: 'approval_complete', config: { workflowKey: 'iso_publish_approval' } }],
        actions: ['notify', 'increment_revision'],
        slaHours: 72,
      },
      { from: 'published', to: 'archived', guards: [], actions: ['notify'] },
      { from: 'shared', to: 'wip', guards: [], actions: ['notify'] },
    ],
  },
  metadataSchema: [
    { key: 'project_code', label: 'Project Code', type: 'text', required: true, aiHint: 'Mã dự án (2-6 ký tự)' },
    { key: 'originator', label: 'Originator', type: 'text', required: true, aiHint: 'Mã tác giả/công ty (2-6 ký tự)' },
    { key: 'volume_system', label: 'Volume / System', type: 'text', required: true, config: { defaultValue: 'ZZ' } },
    { key: 'level_location', label: 'Level / Location', type: 'text', required: true, config: { defaultValue: '00' } },
    { key: 'document_type', label: 'Document Type', type: 'text', required: true, config: { defaultValue: 'DR' } },
    { key: 'discipline', label: 'Discipline / Role', type: 'text', required: true, config: { defaultValue: 'Z' } },
    { key: 'sequence_number', label: 'Sequence Number', type: 'text', required: true, validators: [{ type: 'pattern', config: { pattern: '^\\d{4,6}$' } }] },
    {
      key: 'suitability',
      label: 'Suitability',
      type: 'select',
      required: false,
      config: { options: ['S0', 'S1', 'S2', 'S3', 'S4', 'S6', 'A1', 'A2', 'A3', 'A4', 'CR'] },
    },
    {
      key: 'revision',
      label: 'Revision',
      type: 'text',
      required: true,
      config: { pattern: '^(P\\d{2}(\\.\\d{2})?|C\\d{2})$' },
    },
  ],
  validationRules: [
    {
      key: 'iso_naming',
      label: 'ISO 19650 Naming Convention',
      kind: 'naming',
      severity: 'BLOCK',
      pattern: '^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{1,2}-\\d{4,6}\\.\\w+$',
      config: {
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
      extensions: ['pdf', 'dwg', 'dxf', 'ifc', 'rvt', 'docx', 'xlsx', 'nwd'],
    },
  ],
  approvalWorkflows: [
    {
      key: 'iso_publish_approval',
      name: 'Publish Approval',
      steps: [
        { key: 'step_review', name: 'Review', order: 1, mode: 'SERIAL', approverRoles: ['manager'], requiredApprovals: 1 },
        {
          key: 'step_approve',
          name: 'Approve',
          order: 2,
          mode: 'SERIAL',
          approverRoles: ['owner'],
          requiredApprovals: 1,
          eSignRequired: true,
        },
      ],
      eSignHook: { provider: 'mock', config: {} },
      slaHours: 72,
    },
  ],
};

export const ISO_19650_CDE_PRESET = {
  key: 'iso_19650_cde',
  name: 'ISO 19650 CDE',
  description: 'Common Data Environment pack with ISO 19650 lifecycle and naming.',
  semver: '1.1.0',
  isSystem: true,
  schema: ISO_19650_CDE_PRESET_SCHEMA,
} as const;
