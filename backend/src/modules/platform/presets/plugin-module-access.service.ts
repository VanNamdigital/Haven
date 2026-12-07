import { ForbiddenException, Injectable } from '@nestjs/common';
import { findPluginCatalogEntry } from '../../../generated/plugin-catalog.registry';
import { PresetEngineResolver } from './preset-engine-resolver.service';

export function resolveEnabledPluginConfig(
  modules: Array<{ key: string; enabled: boolean; config?: Record<string, unknown> }>,
  moduleId: string,
  isInstalled: (id: string) => boolean = (id) => Boolean(findPluginCatalogEntry(id)),
): Record<string, unknown> {
  if (!isInstalled(moduleId)) {
    throw new ForbiddenException({
      message: 'This plugin module is not installed in this Haven build.',
      errorCode: 'PLUGIN_MODULE_UNAVAILABLE',
    });
  }
  const module = modules.find((item) => item.key === moduleId && item.enabled);
  if (!module) {
    throw new ForbiddenException({
      message: 'This plugin module is not enabled for the workspace.',
      errorCode: 'PLUGIN_MODULE_DISABLED',
    });
  }
  return module.config ?? {};
}

@Injectable()
export class PluginModuleAccessService {
  constructor(private readonly resolver: PresetEngineResolver) {}

  async getEnabledConfig(workspaceId: string, moduleId: string): Promise<Record<string, unknown>> {
    const preset = await this.resolver.resolve(workspaceId);
    return resolveEnabledPluginConfig(preset.uiModules, moduleId);
  }
}
