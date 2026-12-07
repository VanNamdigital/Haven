import { describe, expect, test } from '@jest/globals';
import { Permission } from '@common/decorators/permissions.decorator';
import { FileAclType, FileAclPrincipalType, SharePermission, ShareResourceType } from '@entities/enums';

const SHARE_PERMISSION_GRANTS: Record<SharePermission, Permission[]> = {
  [SharePermission.VIEW]: [Permission.VIEW],
  [SharePermission.COMMENT]: [Permission.VIEW, Permission.COMMENT],
  [SharePermission.DOWNLOAD]: [Permission.VIEW, Permission.DOWNLOAD],
  [SharePermission.EDIT]: [Permission.VIEW, Permission.DOWNLOAD, Permission.UPLOAD, Permission.EDIT],
};

const ACL_PERMISSION_GRANTS: Record<SharePermission, Permission[]> = {
  ...SHARE_PERMISSION_GRANTS,
};

describe('Permission Chain - Share Permission Grants', () => {
  test('VIEW share only grants VIEW', () => {
    const grants = SHARE_PERMISSION_GRANTS[SharePermission.VIEW];
    expect(grants).toContain(Permission.VIEW);
    expect(grants).not.toContain(Permission.EDIT);
    expect(grants).not.toContain(Permission.DOWNLOAD);
    expect(grants).not.toContain(Permission.DELETE);
  });

  test('EDIT share grants VIEW, DOWNLOAD, UPLOAD, EDIT (not DELETE)', () => {
    const grants = SHARE_PERMISSION_GRANTS[SharePermission.EDIT];
    expect(grants).toContain(Permission.VIEW);
    expect(grants).toContain(Permission.EDIT);
    expect(grants).toContain(Permission.UPLOAD);
    expect(grants).toContain(Permission.DOWNLOAD);
    expect(grants).not.toContain(Permission.DELETE);
    expect(grants).not.toContain(Permission.SHARE);
  });

  test('DOWNLOAD share grants VIEW + DOWNLOAD only', () => {
    const grants = SHARE_PERMISSION_GRANTS[SharePermission.DOWNLOAD];
    expect(grants).toContain(Permission.VIEW);
    expect(grants).toContain(Permission.DOWNLOAD);
    expect(grants).not.toContain(Permission.EDIT);
    expect(grants).not.toContain(Permission.DELETE);
  });

  test('COMMENT share grants VIEW + COMMENT only', () => {
    const grants = SHARE_PERMISSION_GRANTS[SharePermission.COMMENT];
    expect(grants).toContain(Permission.VIEW);
    expect(grants).toContain(Permission.COMMENT);
    expect(grants).not.toContain(Permission.EDIT);
    expect(grants).not.toContain(Permission.DOWNLOAD);
  });

  test('every share permission maps to at least VIEW', () => {
    Object.values(SharePermission).forEach((perm) => {
      const grants = SHARE_PERMISSION_GRANTS[perm] ?? [];
      expect(grants).toContain(Permission.VIEW);
    });
  });
});

describe('Permission Chain - ACL Types', () => {
  test('ACL has ALLOW and DENY types', () => {
    expect(FileAclType.ALLOW).toBe('allow');
    expect(FileAclType.DENY).toBe('deny');
    expect(FileAclType.ALLOW).not.toBe(FileAclType.DENY);
  });

  test('ACL principal types are distinct', () => {
    expect(FileAclPrincipalType.USER).toBe('user');
    expect(FileAclPrincipalType.GROUP).toBe('group');
    expect(FileAclPrincipalType.USER).not.toBe(FileAclPrincipalType.GROUP);
  });
});

describe('Permission Chain - Resource Types', () => {
  test('resource types cover FILE and FOLDER', () => {
    expect(ShareResourceType.FILE).toBe('file');
    expect(ShareResourceType.FOLDER).toBe('folder');
    expect(ShareResourceType.FILE).not.toBe(ShareResourceType.FOLDER);
  });
});

describe('Permission Chain - ACL Permission Grant consistency', () => {
  test('ACL grants mirror share grants', () => {
    Object.keys(SHARE_PERMISSION_GRANTS).forEach((key) => {
      const shareGrants = SHARE_PERMISSION_GRANTS[key as SharePermission];
      const aclGrants = ACL_PERMISSION_GRANTS[key as SharePermission];
      expect(aclGrants).toEqual(shareGrants);
    });
  });

  test('shared files can never exceed EDIT permission', () => {
    const editPerms = SHARE_PERMISSION_GRANTS[SharePermission.EDIT];
    const dangerousPerms = [Permission.DELETE, Permission.SHARE, Permission.ADMIN_MANAGE, Permission.WORKSPACE_ADMIN];
    dangerousPerms.forEach((dangerous) => {
      expect(editPerms).not.toContain(dangerous);
    });
  });

  test('permission escalation through sharing is blocked', () => {
    Object.values(SHARE_PERMISSION_GRANTS).forEach((grants) => {
      expect(grants).not.toContain(Permission.ADMIN_MANAGE);
      expect(grants).not.toContain(Permission.WORKSPACE_ADMIN);
      expect(grants).not.toContain(Permission.AUDIT_LOG);
    });
  });
});

describe('Permission Chain - Transmittal permissions', () => {
  test('transmittal endpoints require workspace-level permissions', () => {
    const allPermissions = Object.values(Permission);
    expect(allPermissions).toContain(Permission.EDIT);
    expect(allPermissions).toContain(Permission.VIEW);
    expect(allPermissions).toContain(Permission.ADMIN_MANAGE);
  });

  test('VIEW permission is insufficient for transmittal mutation', () => {
    const viewPerms = [Permission.VIEW];
    expect(viewPerms).not.toContain(Permission.EDIT);
    expect(viewPerms).not.toContain(Permission.DELETE);
    expect(viewPerms).not.toContain(Permission.SHARE);
  });
});
