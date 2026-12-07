import {
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PresetDefinitionService } from './preset-definition.service';
import { findPluginCatalogEntry } from '../../../generated/plugin-catalog.registry';
import {
  deepCloneSchema,
  PresetSchema,
  validatePresetSchema,
} from './preset-types';

export type PresetPackExport = {
  format: 'trieut-preset-pack';
  formatVersion: 1;
  exportedAt: string;
  preset: {
    key: string;
    name: string;
    description?: string;
    semver: string;
    schema: PresetSchema;
  };
};

export type ImportConflictStrategy = 'RENAME' | 'NEW_VERSION';
const BUILT_IN_MODULES = new Set(['documents', 'drawings', 'models', 'transmittals', 'rfis', 'logs']);

export function presetPluginWarnings(schema: PresetSchema): string[] {
  return schema.uiModules.filter((module) => !BUILT_IN_MODULES.has(module.key) && !findPluginCatalogEntry(module.key))
    .map((module) => `Module '${module.key}' is unavailable in this build. Its configuration is preserved; install and rebuild its package before enabling it at runtime.`);
}

@Injectable()
export class PresetIoService {
  constructor(private readonly definitions: PresetDefinitionService) {}

  async exportPreset(presetId: string): Promise<PresetPackExport> {
    const preset = await this.definitions.getById(presetId);
    return {
      format: 'trieut-preset-pack',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      preset: {
        key: preset.key,
        name: preset.name,
        description: preset.description,
        semver: preset.semver,
        schema: deepCloneSchema(preset.schema),
      },
    };
  }

  async importPreset(
    pack: unknown,
    options?: {
      conflictStrategy?: ImportConflictStrategy;
      newKey?: string;
      createdBy?: string | null;
    },
  ): Promise<{ id: string; key: string; semver: string; warnings: string[] }> {
    const parsed = this.assertPack(pack);
    const warnings = presetPluginWarnings(parsed.preset.schema);
    const strategy = options?.conflictStrategy ?? 'RENAME';
    const existing = await this.definitions.findByKey(parsed.preset.key);

    if (!existing) {
      const created = await this.definitions.create({
        key: parsed.preset.key,
        name: parsed.preset.name,
        description: parsed.preset.description ?? '',
        semver: parsed.preset.semver,
        schema: deepCloneSchema(parsed.preset.schema),
        status: 'DRAFT',
        isSystem: false,
        createdBy: options?.createdBy ?? null,
      });
      return { id: created.id, key: created.key, semver: created.semver, warnings };
    }

    if (strategy === 'RENAME') {
      const newKey = options?.newKey;
      if (!newKey || newKey === parsed.preset.key) {
        throw new ConflictException({
          message: `Preset key '${parsed.preset.key}' already exists.`,
          errorCode: 'PRESET_IMPORT_KEY_CONFLICT',
          conflictStrategy: 'RENAME',
          suggestedAction: 'Provide a new key via conflictStrategy=RENAME.',
        });
      }
      const created = await this.definitions.create({
        key: newKey,
        name: parsed.preset.name,
        description: parsed.preset.description ?? '',
        semver: parsed.preset.semver,
        schema: deepCloneSchema(parsed.preset.schema),
        status: 'DRAFT',
        isSystem: false,
        createdBy: options?.createdBy ?? null,
      });
      return { id: created.id, key: created.key, semver: created.semver, warnings };
    }

    if (existing.isSystem) {
      throw new ConflictException({
        message: 'Cannot create a new version of a system seed preset.',
        errorCode: 'PRESET_SYSTEM_IMMUTABLE',
        suggestedAction: 'Import with conflictStrategy=RENAME and a new key.',
      });
    }

    const nextSemver = this.nextSemver(existing.semver);
    const created = await this.definitions.create({
      key: existing.key,
      name: parsed.preset.name,
      description: parsed.preset.description ?? '',
      semver: nextSemver,
      schema: deepCloneSchema(parsed.preset.schema),
      status: 'DRAFT',
      isSystem: false,
      createdBy: options?.createdBy ?? null,
      clonedFromId: existing.id,
    });
    return { id: created.id, key: created.key, semver: created.semver, warnings };
  }

  private assertPack(pack: unknown): PresetPackExport {
    if (!pack || typeof pack !== 'object') {
      throw new UnprocessableEntityException({
        message: 'Invalid preset pack.',
        errorCode: 'PRESET_PACK_INVALID',
      });
    }
    const p = pack as Partial<PresetPackExport>;
    if (p.format !== 'trieut-preset-pack' || p.formatVersion !== 1) {
      throw new UnprocessableEntityException({
        message: 'Unsupported preset pack format.',
        errorCode: 'PRESET_PACK_FORMAT',
      });
    }
    if (!p.preset?.key || !p.preset?.schema) {
      throw new UnprocessableEntityException({
        message: 'Preset pack missing key or schema.',
        errorCode: 'PRESET_PACK_INVALID',
      });
    }
    const validated = validatePresetSchema(p.preset.schema);
    if (!validated.ok) {
      throw new UnprocessableEntityException({
        message: 'Preset pack schema is invalid.',
        errorCode: 'PRESET_PACK_SCHEMA_INVALID',
        violations: validated.errors,
      });
    }
    return {
      format: 'trieut-preset-pack',
      formatVersion: 1,
      exportedAt: p.exportedAt ?? new Date().toISOString(),
      preset: {
        key: p.preset.key,
        name: p.preset.name ?? p.preset.key,
        description: p.preset.description,
        semver: p.preset.semver ?? '1.0.0',
        schema: validated.schema,
      },
    };
  }

  private nextSemver(semver: string): string {
    const parts = semver.split('.').map((n) => Number(n));
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return '1.0.1';
    return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  }
}
