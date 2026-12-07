import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CAPABILITY_KEYS,
  type CapabilityKey,
  type CapabilityModeValue,
  type SolutionProfileDefinition,
  type SolutionProfileKey,
} from '@common/contracts/capability';
import { AuditService } from '@modules/audit/audit.service';
import {
  CapabilityEntity,
  CapabilityMode,
  WorkspaceCapabilityEntity,
  WorkspaceCapabilitySource,
  WorkspaceEntity,
} from '@entities/index';
import { CAPABILITY_CATALOG, getSolutionProfile, isRegisteredSolutionProfile, SOLUTION_PROFILES } from './solution-profile.registry';

export type EffectiveCapability = {
  key: CapabilityKey;
  name: string;
  category: string;
  description: string;
  version: string;
  enabled: boolean;
  mode: CapabilityModeValue;
  configuration: Record<string, unknown>;
  source: WorkspaceCapabilitySource;
};

type AuditContext = {
  ipAddress?: string;
  userAgent?: string;
};

@Injectable()
export class CapabilitiesService implements OnModuleInit {
  private catalogInitialization: Promise<void> | null = null;

  constructor(
    @InjectRepository(CapabilityEntity)
    private readonly capabilityRepository: Repository<CapabilityEntity>,
    @InjectRepository(WorkspaceCapabilityEntity)
    private readonly workspaceCapabilityRepository: Repository<WorkspaceCapabilityEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    private readonly auditService: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureCatalog();
  }

  async getCatalog(): Promise<Array<Pick<CapabilityEntity, 'key' | 'name' | 'category' | 'description' | 'version' | 'enabled'>>> {
    await this.ensureCatalog();
    return this.capabilityRepository.find({
      select: {
        key: true,
        name: true,
        category: true,
        description: true,
        version: true,
        enabled: true,
      },
      order: { key: 'ASC' },
    });
  }

  getSolutionProfiles(): readonly SolutionProfileDefinition[] {
    return SOLUTION_PROFILES;
  }

  async getEffectiveCapabilities(workspaceId: string): Promise<EffectiveCapability[]> {
    const workspace = await this.requireWorkspace(workspaceId);
    const catalog = await this.getCatalog();
    const assignments = await this.workspaceCapabilityRepository.find({
      where: { workspaceId },
      relations: { capability: true },
    });
    const assignmentsByKey = new Map(
      assignments
        .filter((assignment) => assignment.capability && this.isKnownCapability(assignment.capability.key))
        .map((assignment) => [assignment.capability.key as CapabilityKey, assignment]),
    );
    const catalogByKey = new Map(catalog.map((capability) => [capability.key, capability]));
    const profile = getSolutionProfile(workspace.solutionProfileKey);

    return CAPABILITY_KEYS.map((key) => {
      const catalogEntry = catalogByKey.get(key);
      const assignment = assignmentsByKey.get(key);
      const profileMode = profile.defaultModes[key];
      const selectedMode = assignment?.mode ?? profileMode;
      const enabled = catalogEntry?.enabled ?? false;

      return {
        key,
        name: catalogEntry?.name ?? key,
        category: catalogEntry?.category ?? 'business',
        description: catalogEntry?.description ?? '',
        version: catalogEntry?.version ?? '1',
        enabled,
        mode: (enabled ? selectedMode : CapabilityMode.DISABLED) as CapabilityModeValue,
        configuration: assignment?.configuration ?? {},
        source: assignment?.source ?? WorkspaceCapabilitySource.PROFILE,
      };
    });
  }

  async getEffectiveCapabilityMode(workspaceId: string, key: string): Promise<CapabilityModeValue> {
    if (!this.isKnownCapability(key)) {
      return CapabilityMode.DISABLED;
    }

    const capability = (await this.getEffectiveCapabilities(workspaceId)).find((item) => item.key === key);
    return capability?.mode ?? CapabilityMode.DISABLED;
  }

  async updateWorkspaceCapability(
    actor: { id: string },
    workspaceId: string,
    key: CapabilityKey,
    input: { mode: CapabilityMode; configuration?: Record<string, unknown> },
    context?: AuditContext,
  ): Promise<EffectiveCapability> {
    await this.ensureCatalog();
    await this.requireWorkspace(workspaceId);
    const capability = await this.capabilityRepository.findOne({ where: { key } });
    if (!capability) {
      throw new NotFoundException({
        message: 'Capability is not registered.',
        errorCode: 'CAPABILITY_NOT_FOUND',
        suggestedAction: 'Choose a capability from the catalog.',
      });
    }

    const previous = await this.workspaceCapabilityRepository.findOne({
      where: { workspaceId, capabilityId: capability.id },
    });
    const assignment = this.workspaceCapabilityRepository.create({
      ...(previous ?? {}),
      workspaceId,
      capabilityId: capability.id,
      mode: input.mode,
      configuration: input.configuration ?? previous?.configuration ?? {},
      source: WorkspaceCapabilitySource.OVERRIDE,
    });
    await this.workspaceCapabilityRepository.save(assignment);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.capability.update',
      resourceType: 'workspace_capability',
      resourceId: assignment.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        capabilityKey: key,
        previousMode: previous?.mode ?? getSolutionProfile((await this.requireWorkspace(workspaceId)).solutionProfileKey).defaultModes[key],
        mode: input.mode,
        source: WorkspaceCapabilitySource.OVERRIDE,
        configurationKeys: Object.keys(input.configuration ?? previous?.configuration ?? {}).sort(),
      },
    });

    const effective = (await this.getEffectiveCapabilities(workspaceId)).find((item) => item.key === key);
    if (!effective) {
      throw new NotFoundException({ message: 'Capability is not registered.', errorCode: 'CAPABILITY_NOT_FOUND' });
    }
    return effective;
  }

  async updateSolutionProfile(
    actor: { id: string },
    workspaceId: string,
    solutionProfile: SolutionProfileKey,
    context?: AuditContext,
  ): Promise<{ solutionProfile: SolutionProfileKey; capabilities: EffectiveCapability[] }> {
    if (!isRegisteredSolutionProfile(solutionProfile)) {
      throw new NotFoundException({
        message: 'Solution profile is not registered.',
        errorCode: 'SOLUTION_PROFILE_NOT_FOUND',
        suggestedAction: 'Choose a profile from the profile catalog.',
      });
    }

    const workspace = await this.requireWorkspace(workspaceId);
    const previousProfile = getSolutionProfile(workspace.solutionProfileKey).key;
    workspace.solutionProfileKey = solutionProfile;
    await this.workspaceRepository.save(workspace);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.solution_profile.update',
      resourceType: 'workspace',
      resourceId: workspaceId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        previousProfile,
        solutionProfile,
        overrideCount: await this.workspaceCapabilityRepository.count({
          where: { workspaceId, source: WorkspaceCapabilitySource.OVERRIDE },
        }),
      },
    });

    return {
      solutionProfile,
      capabilities: await this.getEffectiveCapabilities(workspaceId),
    };
  }

  private async ensureCatalog(): Promise<void> {
    if (!this.catalogInitialization) {
      this.catalogInitialization = this.capabilityRepository
        .upsert(
          CAPABILITY_CATALOG.map(({ key, name, category, description, version }) => ({
            key,
            name,
            category,
            description,
            version,
          })),
          ['key'],
        )
        .then(() => undefined)
        .catch((error: unknown) => {
          this.catalogInitialization = null;
          throw error;
        });
    }

    await this.catalogInitialization;
  }

  private async requireWorkspace(workspaceId: string): Promise<WorkspaceEntity> {
    const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
        suggestedAction: 'Verify the workspace ID and retry.',
      });
    }
    return workspace;
  }

  private isKnownCapability(key: string): key is CapabilityKey {
    return (CAPABILITY_KEYS as readonly string[]).includes(key);
  }
}
