import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileEntity } from '@entities/file.entity';
import { PresetBindingService } from './preset-binding.service';
import {
  emptyPresetSchema,
  ResolvedPreset,
} from './preset-types';
import { findPluginCatalogEntry } from '../../../generated/plugin-catalog.registry';

const BUILT_IN_UI_MODULES = new Set(['documents', 'drawings', 'models', 'transmittals', 'rfis', 'logs']);

@Injectable()
export class PresetEngineResolver {
  private cache = new Map<string, { value: ResolvedPreset; expiresAt: number }>();
  private readonly ttlMs = 60_000;

  constructor(
    private readonly bindingService: PresetBindingService,
    @InjectRepository(FileEntity)
    private readonly fileRepo: Repository<FileEntity>,
  ) {}

  async resolve(workspaceId: string): Promise<ResolvedPreset> {
    const cacheKey = `preset:resolved:${workspaceId}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    const value = await this.resolveUncached(workspaceId);
    this.cache.set(cacheKey, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
    return value;
  }

  async resolveForFile(fileId: string): Promise<ResolvedPreset> {
    const file = await this.fileRepo.findOne({ where: { id: fileId } });
    if (!file) {
      return this.emptyResolved();
    }
    return this.resolve(file.workspaceId);
  }

  invalidate(workspaceId: string): void {
    this.cache.delete(`preset:resolved:${workspaceId}`);
  }

  invalidateAll(): void {
    this.cache.clear();
  }

  private async resolveUncached(workspaceId: string): Promise<ResolvedPreset> {
    const binding = await this.bindingService.getActiveBinding(workspaceId);
    if (!binding) {
      return this.emptyResolved();
    }
    const schema = this.bindingService.resolveSchemaSnapshot(binding);
    return {
      bindingId: binding.id,
      presetId: binding.presetId,
      presetKey: binding.preset?.key ?? null,
      presetSemver: binding.presetSemver,
      i18n: schema.i18n || binding.preset?.schema?.i18n
        ? { ...(binding.preset?.schema?.i18n ?? {}), ...(schema.i18n ?? {}), entries: { ...(binding.preset?.schema?.i18n?.entries ?? {}), ...(schema.i18n?.entries ?? {}) } }
        : undefined,
      informationManagement: schema.informationManagement,
      uiModules: (schema.uiModules ?? []).filter((module) =>
        BUILT_IN_UI_MODULES.has(module.key) || Boolean(findPluginCatalogEntry(module.key)),
      ),
      lifecycleStates: schema.lifecycleStates?.states ?? [],
      lifecycleTransitions: schema.lifecycleStates?.transitions ?? [],
      metadataSchema: schema.metadataSchema ?? [],
      validationRules: schema.validationRules ?? [],
      approvalWorkflows: schema.approvalWorkflows ?? [],
      source: 'BOUND',
    };
  }

  private emptyResolved(): ResolvedPreset {
    const schema = emptyPresetSchema();
    return {
      bindingId: null,
      presetId: null,
      presetKey: null,
      presetSemver: null,
      uiModules: schema.uiModules,
      lifecycleStates: schema.lifecycleStates.states,
      lifecycleTransitions: schema.lifecycleStates.transitions,
      metadataSchema: schema.metadataSchema,
      validationRules: schema.validationRules,
      approvalWorkflows: schema.approvalWorkflows,
      source: 'DEFAULT_EMPTY',
    };
  }
}
