import { pluginModules } from '../../generated/plugins.registry';
import type { PluginCatalogEntry } from './presetTypes';

type BundledModule = { id: string; pluginId: string; version: string };

/** Only offer modules present in both deployment artifacts. */
export function reconcilePluginCatalog(
  catalog: PluginCatalogEntry[],
  bundled: readonly BundledModule[] = pluginModules,
): { items: PluginCatalogEntry[]; unavailable: string[] } {
  const items = catalog.filter((entry) => bundled.some((module) =>
    module.id === entry.id && module.pluginId === entry.pluginId && module.version === entry.version,
  ));
  return { items, unavailable: catalog.filter((entry) => !items.includes(entry)).map((entry) => entry.id) };
}
