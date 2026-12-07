import { SetMetadata } from '@nestjs/common';

export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';

export enum Permission {
  VIEW = 'view',
  COMMENT = 'comment',
  UPLOAD = 'upload',
  EDIT = 'edit',
  DELETE = 'delete',
  DOWNLOAD = 'download',
  SHARE = 'share',
  APPROVE = 'approve',
  AUDIT_LOG = 'audit_log',
  VERSION_MANAGEMENT = 'version_management',
  WORKFLOW_MANAGE = 'workflow_manage',
  TASK_MANAGE = 'task_manage',
  ISSUE_MANAGE = 'issue_manage',
  ADMIN_MANAGE = 'admin_manage',
  WORKSPACE_ADMIN = 'workspace_admin',
}

export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
