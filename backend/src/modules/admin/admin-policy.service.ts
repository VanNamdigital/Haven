import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { SystemSettingsEntity } from '@entities/system-settings.entity'
import { AuditService } from '@modules/audit/audit.service'
import {
  AdminSharingPolicyDto,
  AdminSecurityPolicyDto,
} from './dto-admin'

export type GlobalSharingPolicy = {
  allowPublicLinks: boolean
  allowExternalUsers: boolean
  requireLinkExpiry: boolean
  requireLinkPassword: boolean
  allowedDomains: string[]
}

export type GlobalSecurityPolicy = {
  blockedFileExtensions: string[]
  maxFileSizeBytes: number
  sessionTimeoutSeconds: number
}

const DEFAULT_SHARING_POLICY: GlobalSharingPolicy = {
  allowPublicLinks: true,
  allowExternalUsers: false,
  requireLinkExpiry: false,
  requireLinkPassword: false,
  allowedDomains: [],
}

const DEFAULT_SECURITY_POLICY: GlobalSecurityPolicy = {
  blockedFileExtensions: ['exe', 'bat', 'cmd', 'ps1', 'vbs', 'scr', 'msi'],
  maxFileSizeBytes: 5368709120,
  sessionTimeoutSeconds: 604800,
}

@Injectable()
export class AdminPolicyService {
  constructor(
    @InjectRepository(SystemSettingsEntity)
    private readonly settingsRepository: Repository<SystemSettingsEntity>,
    private readonly auditService: AuditService,
  ) {}

  async getSharingPolicy(): Promise<GlobalSharingPolicy> {
    const row = await this.settingsRepository.findOne({ where: { key: 'sharing_policy' } })
    if (!row) {
      return { ...DEFAULT_SHARING_POLICY }
    }
    const value = row.value as unknown as Partial<GlobalSharingPolicy> & {
      allowedExternalDomains?: string[]
    }
    return {
      allowPublicLinks: value.allowPublicLinks ?? DEFAULT_SHARING_POLICY.allowPublicLinks,
      allowExternalUsers: value.allowExternalUsers ?? DEFAULT_SHARING_POLICY.allowExternalUsers,
      requireLinkExpiry: value.requireLinkExpiry ?? DEFAULT_SHARING_POLICY.requireLinkExpiry,
      requireLinkPassword: value.requireLinkPassword ?? DEFAULT_SHARING_POLICY.requireLinkPassword,
      allowedDomains: value.allowedDomains ?? value.allowedExternalDomains ?? DEFAULT_SHARING_POLICY.allowedDomains,
    }
  }

  async updateSharingPolicy(
    actor: { id: string; roles?: string[] },
    body: AdminSharingPolicyDto,
  ): Promise<GlobalSharingPolicy> {
    const current = await this.getSharingPolicy()
    const policy: GlobalSharingPolicy = {
      allowPublicLinks: body.allowPublicLinks ?? current.allowPublicLinks,
      allowExternalUsers: body.allowExternalUsers ?? current.allowExternalUsers,
      requireLinkExpiry: body.requireLinkExpiry ?? current.requireLinkExpiry,
      requireLinkPassword: body.requireLinkPassword ?? current.requireLinkPassword,
      allowedDomains: body.allowedDomains ?? current.allowedDomains,
    }

    await this.upsertSetting('sharing_policy', policy as unknown as Record<string, unknown>)

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.policy.sharing.update',
      resourceType: 'system_setting',
      resourceId: 'sharing_policy',
      details: policy as unknown as Record<string, unknown>,
    })

    return policy
  }

  async getSecurityPolicy(): Promise<GlobalSecurityPolicy> {
    const row = await this.settingsRepository.findOne({ where: { key: 'security_policy' } })
    if (!row) {
      return { ...DEFAULT_SECURITY_POLICY }
    }
    const value = row.value as unknown as Partial<GlobalSecurityPolicy> & {
      sessionTimeoutMinutes?: number
    }
    const legacyMinutes = value.sessionTimeoutMinutes
    return {
      blockedFileExtensions: value.blockedFileExtensions ?? DEFAULT_SECURITY_POLICY.blockedFileExtensions,
      maxFileSizeBytes: value.maxFileSizeBytes ?? DEFAULT_SECURITY_POLICY.maxFileSizeBytes,
      sessionTimeoutSeconds:
        value.sessionTimeoutSeconds ??
        (legacyMinutes !== undefined ? Math.round(Number(legacyMinutes) * 60) : DEFAULT_SECURITY_POLICY.sessionTimeoutSeconds),
    }
  }

  async updateSecurityPolicy(
    actor: { id: string; roles?: string[] },
    body: AdminSecurityPolicyDto,
  ): Promise<GlobalSecurityPolicy> {
    const current = await this.getSecurityPolicy()
    const policy: GlobalSecurityPolicy = {
      blockedFileExtensions: body.blockedFileExtensions ?? current.blockedFileExtensions,
      maxFileSizeBytes: body.maxFileSizeBytes ?? current.maxFileSizeBytes,
      sessionTimeoutSeconds: body.sessionTimeoutSeconds ?? current.sessionTimeoutSeconds,
    }

    await this.upsertSetting('security_policy', policy as unknown as Record<string, unknown>)

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.policy.security.update',
      resourceType: 'system_setting',
      resourceId: 'security_policy',
      details: policy as unknown as Record<string, unknown>,
    })

    return policy
  }

  private async upsertSetting(key: string, value: Record<string, unknown>): Promise<void> {
    let row = await this.settingsRepository.findOne({ where: { key } })
    if (!row) {
      row = this.settingsRepository.create({ key, value })
    } else {
      row.value = value
    }
    await this.settingsRepository.save(row)
  }
}
