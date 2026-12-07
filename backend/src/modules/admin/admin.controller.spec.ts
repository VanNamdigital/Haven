import { describe, expect, it } from '@jest/globals';
import { Permission, REQUIRED_PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import type { AuditService } from '@modules/audit/audit.service';
import { AdminController } from './admin.controller';

describe('AdminController audit list', () => {
  it('uses the admin-wide audit service query and requires admin management permission', async () => {
    const query = { limit: 25 };
    const result = { total: 1, items: [{ id: 'audit-1' }] };
    const auditService = { query: async (params: typeof query) => {
      expect(params).toBe(query);
      return result;
    } };
    const controller = new AdminController(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      auditService as unknown as AuditService,
    );

    await expect(controller.listAuditLogs(query)).resolves.toBe(result);
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AdminController.prototype.listAuditLogs)).toContain(Permission.ADMIN_MANAGE);
  });
});
