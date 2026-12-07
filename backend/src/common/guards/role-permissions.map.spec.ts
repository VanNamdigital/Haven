import { describe, expect, it } from '@jest/globals';
import { Permission } from '@common/decorators/permissions.decorator';
import { WorkspaceRole } from './workspace-role.enum';
import { ROLE_PERMISSIONS } from './role-permissions.map';

describe('ROLE_PERMISSIONS matrix', () => {
  it('keeps administrative workspace roles fully privileged', () => {
    for (const role of [
      WorkspaceRole.SUPER_ADMIN,
      WorkspaceRole.OWNER,
      WorkspaceRole.MANAGER,
      WorkspaceRole.WORKSPACE_ADMIN,
    ]) {
      expect(ROLE_PERMISSIONS[role]).toEqual(expect.arrayContaining([
        Permission.VIEW,
        Permission.UPLOAD,
        Permission.EDIT,
        Permission.DELETE,
        Permission.DOWNLOAD,
        Permission.SHARE,
        Permission.AUDIT_LOG,
        Permission.VERSION_MANAGEMENT,
        Permission.WORKSPACE_ADMIN,
        Permission.APPROVE,
        Permission.WORKFLOW_MANAGE,
        Permission.TASK_MANAGE,
        Permission.ISSUE_MANAGE,
      ]));
    }
  });

  it('keeps viewer and guest read-only', () => {
    expect(ROLE_PERMISSIONS[WorkspaceRole.VIEWER]).toEqual([Permission.VIEW, Permission.DOWNLOAD]);
    expect(ROLE_PERMISSIONS[WorkspaceRole.GUEST]).toEqual([Permission.VIEW]);
  });

  it('keeps custom roles empty until resolved from workspace custom role records', () => {
    expect(ROLE_PERMISSIONS[WorkspaceRole.CUSTOM]).toEqual([]);
  });
});
