import { Permission } from '@common/decorators/permissions.decorator';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';

const ALL_PERMISSIONS = Object.freeze([
  Permission.VIEW,
  Permission.COMMENT,
  Permission.UPLOAD,
  Permission.EDIT,
  Permission.DELETE,
  Permission.DOWNLOAD,
  Permission.SHARE,
  Permission.APPROVE,
  Permission.AUDIT_LOG,
  Permission.VERSION_MANAGEMENT,
  Permission.WORKFLOW_MANAGE,
  Permission.TASK_MANAGE,
  Permission.ISSUE_MANAGE,
  Permission.ADMIN_MANAGE,
  Permission.WORKSPACE_ADMIN,
]);

const FULL_ADMIN = [...ALL_PERMISSIONS];
const FULL_ADMIN_NO_ADMIN_MANAGE = ALL_PERMISSIONS.filter((p) => p !== Permission.ADMIN_MANAGE) as Permission[];
const EDITOR_PERMS = ALL_PERMISSIONS.filter(
  (p) => p !== Permission.ADMIN_MANAGE && p !== Permission.WORKSPACE_ADMIN && p !== Permission.AUDIT_LOG,
) as Permission[];

export const ROLE_PERMISSIONS: Record<WorkspaceRole, Permission[]> = {
  [WorkspaceRole.SUPER_ADMIN]: FULL_ADMIN,
  [WorkspaceRole.OWNER]: FULL_ADMIN,
  [WorkspaceRole.MANAGER]: FULL_ADMIN_NO_ADMIN_MANAGE,
  [WorkspaceRole.WORKSPACE_ADMIN]: FULL_ADMIN,
  [WorkspaceRole.EDITOR]: EDITOR_PERMS,
  [WorkspaceRole.CONTRIBUTOR]: [
    Permission.VIEW,
    Permission.COMMENT,
    Permission.UPLOAD,
    Permission.EDIT,
    Permission.DOWNLOAD,
    Permission.TASK_MANAGE,
  ],
  [WorkspaceRole.VIEWER]: [Permission.VIEW, Permission.DOWNLOAD],
  [WorkspaceRole.GUEST]: [Permission.VIEW],
  [WorkspaceRole.CUSTOM]: [],
};
