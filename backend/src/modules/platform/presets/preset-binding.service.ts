import {
  ConflictException,
  BadRequestException,
  Injectable,
  Inject,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { WorkspacePresetBindingEntity } from '@entities/workspace-preset-binding.entity';
import { WorkspaceEntity } from '@entities/workspace.entity';
import { PresetDefinitionEntity } from '@entities/preset-definition.entity';
import { MetadataSchemaEntity } from '@entities/metadata-schema.entity';
import { WorkspaceCapabilityEntity } from '@entities/workspace-capability.entity';
import { WorkspaceCapabilitySource } from '@entities/enums';
import { isSolutionProfileKey, type SolutionProfileKey } from '@common/contracts/capability';
import { AUDIT_SINK, type AuditSink } from '@platform/ports';
import {
  deepCloneSchema,
  mergePresetSchema,
  PresetBindingSource,
  PresetSchema,
  validatePresetSchema,
} from './preset-types';

@Injectable()
export class PresetBindingService {
  constructor(
    @InjectRepository(WorkspacePresetBindingEntity)
    private readonly bindingRepo: Repository<WorkspacePresetBindingEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo: Repository<WorkspaceEntity>,
    @InjectRepository(PresetDefinitionEntity)
    private readonly presetRepo: Repository<PresetDefinitionEntity>,
    private readonly dataSource: DataSource,
    @Inject(AUDIT_SINK) private readonly audit: AuditSink,
  ) {}

  async getActiveBinding(workspaceId: string): Promise<WorkspacePresetBindingEntity | null> {
    return this.bindingRepo.findOne({
      where: { workspaceId, isActive: true },
      relations: ['preset'],
    });
  }

  async listBindings(workspaceId: string): Promise<WorkspacePresetBindingEntity[]> {
    return this.bindingRepo.find({ where: { workspaceId }, order: { boundAt: 'DESC' } });
  }

  async bind(input: {
    workspaceId: string;
    presetId: string;
    overrides?: Record<string, unknown>;
    source?: PresetBindingSource;
    boundBy?: string | null;
    solutionProfile?: SolutionProfileKey;
  }): Promise<WorkspacePresetBindingEntity> {
    if (input.solutionProfile !== undefined && !isSolutionProfileKey(input.solutionProfile))
      throw new BadRequestException({ errorCode: 'SOLUTION_PROFILE_NOT_FOUND', message: 'Choose a registered solution profile.' });
    const preset = await this.presetRepo.findOne({ where: { id: input.presetId } });
    if (!preset) {
      throw new NotFoundException({
        message: 'Preset not found.',
        errorCode: 'PRESET_NOT_FOUND',
        suggestedAction: 'Select an existing preset.',
      });
    }
    const workspace = await this.workspaceRepo.findOne({ where: { id: input.workspaceId } });
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
        suggestedAction: 'Check the workspace ID.',
      });
    }

    const effectiveSchema = mergePresetSchema(preset.schema, input.overrides);
    const validation = validatePresetSchema(effectiveSchema);
    if (!validation.ok) throw new BadRequestException({ errorCode: 'PRESET_SCHEMA_INVALID', message: 'Workspace preset overrides are invalid.', errors: validation.errors });
    return this.dataSource.transaction(async (manager) => {
      const bindingRepo = manager.getRepository(WorkspacePresetBindingEntity);
      const workspaceRepo = manager.getRepository(WorkspaceEntity);
      const metadataRepo = manager.getRepository(MetadataSchemaEntity);
      const currentWorkspace = await workspaceRepo.findOne({
        where: { id: input.workspaceId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!currentWorkspace) {
        throw new NotFoundException({ message: 'Workspace not found.', errorCode: 'WORKSPACE_NOT_FOUND' });
      }
      const current = await bindingRepo.findOne({ where: { workspaceId: input.workspaceId, isActive: true } });
      if (current) {
        current.isActive = false;
        current.unboundAt = new Date();
        await bindingRepo.save(current);
      }

      const binding = bindingRepo.create({
        workspaceId: input.workspaceId,
        presetId: preset.id,
        presetSemver: preset.semver,
        schemaSnapshot: deepCloneSchema(preset.schema),
        overrides: input.overrides ?? {},
        source: input.source ?? 'CUSTOM',
        isActive: true,
        boundBy: input.boundBy ?? null,
        boundAt: new Date(),
        unboundAt: null,
      });
      const saved = await bindingRepo.save(binding);
      const previousProfile = currentWorkspace.solutionProfileKey;
      currentWorkspace.activePresetBindingId = saved.id;
      if (input.solutionProfile !== undefined) currentWorkspace.solutionProfileKey = input.solutionProfile;
      await workspaceRepo.save(currentWorkspace);

      const previousPresetFields = await metadataRepo.find({
        where: { workspaceId: input.workspaceId, source: 'PRESET', deletedAt: IsNull() },
      });
      for (const field of previousPresetFields) {
        field.deletedAt = new Date();
        await metadataRepo.save(field);
      }

      const schema = effectiveSchema;
      for (const [displayOrder, field] of schema.metadataSchema.entries()) {
        const existing = await metadataRepo.findOne({ where: { workspaceId: input.workspaceId, fieldKey: field.key } });
        const values = {
          workspaceId: input.workspaceId,
          presetBindingId: saved.id,
          fieldKey: field.key,
          fieldLabel: field.label,
          fieldType: field.type,
          required: field.required,
          config: {
            ...(field.config ?? {}),
            ...(field.validators ? { validators: field.validators } : {}),
          },
          displayOrder: field.displayOrder ?? displayOrder,
          searchable: true,
          aiHint: field.aiHint ?? null,
          source: 'PRESET' as const,
          deletedAt: null,
        };
        if (existing && existing.source !== 'PRESET') continue;
        if (existing) {
          Object.assign(existing, values);
          await metadataRepo.save(existing);
        } else {
          await metadataRepo.save(metadataRepo.create(values));
        }
      }
      if (input.solutionProfile !== undefined && previousProfile !== input.solutionProfile) {
        await this.audit.log({
          workspaceId: input.workspaceId,
          userId: input.boundBy ?? null,
          action: 'workspace.solution_profile.update',
          resourceType: 'workspace',
          resourceId: input.workspaceId,
          details: {
            previousProfile,
            solutionProfile: input.solutionProfile,
            presetBindingId: saved.id,
            overrideCount: await manager.getRepository(WorkspaceCapabilityEntity).count({
              where: { workspaceId: input.workspaceId, source: WorkspaceCapabilitySource.OVERRIDE },
            }),
          },
        }, manager);
      }
      return saved;
    });
  }

  async unbind(workspaceId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const bindingRepo = manager.getRepository(WorkspacePresetBindingEntity);
      const workspaceRepo = manager.getRepository(WorkspaceEntity);
      const metadataRepo = manager.getRepository(MetadataSchemaEntity);
      const active = await bindingRepo.findOne({ where: { workspaceId, isActive: true } });
      if (!active) {
        throw new ConflictException({
          message: 'No active preset binding to remove.',
          errorCode: 'PRESET_BINDING_NONE',
          suggestedAction: 'Bind a preset first.',
        });
      }
      active.isActive = false;
      active.unboundAt = new Date();
      await bindingRepo.save(active);
      const workspace = await workspaceRepo.findOne({ where: { id: workspaceId } });
      if (workspace) {
        workspace.activePresetBindingId = null;
        await workspaceRepo.save(workspace);
      }
      await metadataRepo.update(
        { workspaceId, presetBindingId: active.id, source: 'PRESET', deletedAt: IsNull() },
        { deletedAt: new Date() },
      );
    });
  }

  resolveSchemaSnapshot(binding: WorkspacePresetBindingEntity): PresetSchema {
    return mergePresetSchema(binding.schemaSnapshot, binding.overrides);
  }
}
