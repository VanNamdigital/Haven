import { describe, expect, it } from '@jest/globals';
import type { Repository } from 'typeorm';
import type { AuditService } from '@modules/audit/audit.service';
import { SystemSettingsEntity } from '@entities/system-settings.entity';
import { AdminPolicyService } from './admin-policy.service';
import type { AdminSecurityPolicyDto, AdminSharingPolicyDto } from './dto-admin';

class SettingsRepository {
  readonly rows: SystemSettingsEntity[] = [];

  async findOne({ where }: { where: { key: string } }): Promise<SystemSettingsEntity | null> {
    return this.rows.find((row) => row.key === where.key) ?? null;
  }

  create(input: Partial<SystemSettingsEntity>): SystemSettingsEntity {
    return { id: `setting-${this.rows.length + 1}`, ...input } as SystemSettingsEntity;
  }

  async save(row: SystemSettingsEntity): Promise<SystemSettingsEntity> {
    const index = this.rows.findIndex((existing) => existing.key === row.key);
    if (index >= 0) this.rows[index] = row;
    else this.rows.push(row);
    return row;
  }
}

class AuditRecorder {
  readonly entries: Array<Record<string, unknown>> = [];

  async log(entry: Record<string, unknown>): Promise<void> {
    this.entries.push(entry);
  }
}

function createService(): {
  service: AdminPolicyService;
  settings: SettingsRepository;
  audit: AuditRecorder;
} {
  const settings = new SettingsRepository();
  const audit = new AuditRecorder();
  return {
    service: new AdminPolicyService(
      settings as unknown as Repository<SystemSettingsEntity>,
      audit as unknown as AuditService,
    ),
    settings,
    audit,
  };
}

describe('AdminPolicyService', () => {
  it('merges partial sharing updates instead of dropping existing values', async () => {
    const { service, settings, audit } = createService();

    const first = await service.updateSharingPolicy(
      { id: 'admin-1' },
      { allowPublicLinks: false } as AdminSharingPolicyDto,
    );
    const second = await service.updateSharingPolicy(
      { id: 'admin-1' },
      { allowedDomains: ['contoso.com'] } as AdminSharingPolicyDto,
    );

    expect(first).toMatchObject({ allowPublicLinks: false, allowExternalUsers: false });
    expect(second).toMatchObject({ allowPublicLinks: false, allowedDomains: ['contoso.com'] });
    expect(settings.rows.find((row) => row.key === 'sharing_policy')?.value).toMatchObject({
      allowPublicLinks: false,
      allowedDomains: ['contoso.com'],
    });
    expect(audit.entries).toHaveLength(2);
  });

  it('keeps security units in seconds and merges partial updates', async () => {
    const { service } = createService();

    await service.updateSecurityPolicy(
      { id: 'admin-1' },
      { sessionTimeoutSeconds: 3600 } as AdminSecurityPolicyDto,
    );
    const result = await service.updateSecurityPolicy(
      { id: 'admin-1' },
      { blockedFileExtensions: ['exe'] } as AdminSecurityPolicyDto,
    );

    expect(result.sessionTimeoutSeconds).toBe(3600);
    expect(result.blockedFileExtensions).toEqual(['exe']);
    expect(result.maxFileSizeBytes).toBe(5368709120);
  });

  it('reads legacy aliases while returning canonical policy fields', async () => {
    const { service, settings } = createService();
    settings.rows.push({
      id: 'legacy-sharing',
      key: 'sharing_policy',
      value: { allowedExternalDomains: ['legacy.example'] },
    } as unknown as SystemSettingsEntity);
    settings.rows.push({
      id: 'legacy-security',
      key: 'security_policy',
      value: { sessionTimeoutMinutes: 45 },
    } as unknown as SystemSettingsEntity);

    await expect(service.getSharingPolicy()).resolves.toMatchObject({
      allowedDomains: ['legacy.example'],
    });
    await expect(service.getSecurityPolicy()).resolves.toMatchObject({
      sessionTimeoutSeconds: 2700,
    });
  });
});
