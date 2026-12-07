import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PresetDefinitionEntity } from '@entities/preset-definition.entity';
import {
  deepCloneSchema,
  PresetSchema,
  PresetStatus,
  validatePresetSchema,
} from './preset-types';

export type CreatePresetInput = {
  key: string;
  name: string;
  description?: string;
  semver: string;
  schema: PresetSchema;
  status?: PresetStatus;
  isSystem?: boolean;
  createdBy?: string | null;
  clonedFromId?: string | null;
};

function bumpPatch(semver: string): string {
  const parts = semver.split('.').map((p) => Number(p));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return '1.0.0';
  return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
}

@Injectable()
export class PresetDefinitionService {
  constructor(
    @InjectRepository(PresetDefinitionEntity)
    private readonly repo: Repository<PresetDefinitionEntity>,
  ) {}

  async list(filter?: { status?: PresetStatus }): Promise<PresetDefinitionEntity[]> {
    if (filter?.status) {
      return this.repo.find({ where: { status: filter.status }, order: { createdAt: 'DESC' } });
    }
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }

  async getById(id: string): Promise<PresetDefinitionEntity> {
    const preset = await this.repo.findOne({ where: { id } });
    if (!preset) {
      throw new NotFoundException({
        message: 'Preset not found.',
        errorCode: 'PRESET_NOT_FOUND',
        suggestedAction: 'Check the preset ID and retry.',
      });
    }
    return preset;
  }

  async findByKey(key: string): Promise<PresetDefinitionEntity | null> {
    return this.repo.findOne({ where: { key } });
  }

  async create(input: CreatePresetInput): Promise<PresetDefinitionEntity> {
    this.assertSchema(input.schema);
    const existing = await this.repo.findOne({
      where: { key: input.key, semver: input.semver },
    });
    if (existing) {
      throw new ConflictException({
        message: `Preset key '${input.key}' v${input.semver} already exists.`,
        errorCode: 'PRESET_KEY_CONFLICT',
        suggestedAction: 'Choose a different key/semver or clone with a new key.',
      });
    }
    const entity = this.repo.create({
      key: input.key,
      name: input.name,
      description: input.description ?? '',
      semver: input.semver,
      schema: deepCloneSchema(input.schema),
      status: input.status ?? 'DRAFT',
      isSystem: input.isSystem ?? false,
      createdBy: input.createdBy ?? null,
      clonedFromId: input.clonedFromId ?? null,
    });
    return this.repo.save(entity);
  }

  async clone(
    sourceId: string,
    dto: { key: string; name: string; semver?: string; createdBy?: string | null },
  ): Promise<PresetDefinitionEntity> {
    const source = await this.getById(sourceId);
    return this.create({
      key: dto.key,
      name: dto.name,
      description: source.description,
      semver: dto.semver ?? '1.0.0',
      schema: deepCloneSchema(source.schema),
      status: 'DRAFT',
      isSystem: false,
      createdBy: dto.createdBy ?? null,
      clonedFromId: source.id,
    });
  }

  /**
   * Schema change on a PUBLISHED preset auto-creates a new semver row and
   * archives the old one. Bindings keep pointing at the old snapshot.
   */
  async update(
    id: string,
    patch: {
      name?: string;
      description?: string;
      status?: PresetStatus;
      schema?: PresetSchema;
    },
  ): Promise<PresetDefinitionEntity> {
    const preset = await this.getById(id);
    if (preset.isSystem && patch.schema) {
      throw new ConflictException({
        message: 'System seed presets cannot be edited. Clone them first.',
        errorCode: 'PRESET_SYSTEM_IMMUTABLE',
        suggestedAction: 'Clone the system preset and edit the clone.',
      });
    }

    if (patch.schema) {
      this.assertSchema(patch.schema);
      if (preset.status === 'PUBLISHED') {
        const next = await this.create({
          key: preset.key,
          name: patch.name ?? preset.name,
          description: patch.description ?? preset.description,
          semver: bumpPatch(preset.semver),
          schema: patch.schema,
          status: 'PUBLISHED',
          isSystem: false,
          createdBy: preset.createdBy,
          clonedFromId: preset.id,
        });
        preset.status = 'ARCHIVED';
        await this.repo.save(preset);
        return next;
      }
      preset.schema = deepCloneSchema(patch.schema);
    }
    if (patch.name !== undefined) preset.name = patch.name;
    if (patch.description !== undefined) preset.description = patch.description;
    if (patch.status !== undefined) preset.status = patch.status;
    return this.repo.save(preset);
  }

  async delete(id: string): Promise<void> {
    const preset = await this.getById(id);
    if (preset.isSystem) {
      throw new ConflictException({
        message: 'System seed presets cannot be deleted.',
        errorCode: 'PRESET_SYSTEM_IMMUTABLE',
        suggestedAction: 'Archive or clone instead.',
      });
    }
    await this.repo.remove(preset);
  }

  private assertSchema(schema: PresetSchema | unknown): void {
    const result = validatePresetSchema(schema);
    if (!result.ok) {
      throw new UnprocessableEntityException({
        message: 'Invalid preset schema.',
        errorCode: 'PRESET_SCHEMA_INVALID',
        violations: result.errors,
        suggestedAction: 'Ensure all five blocks are present and well-formed.',
      });
    }
  }
}
