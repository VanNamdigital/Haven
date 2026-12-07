import type { ComponentType } from 'react';
import { default as FrontendPlugin0Module0 } from './plugins/haven-pdf-watermark/frontend/index';

export type HavenPluginConfigSchema = { type: "object"; properties?: Record<string, { type: "string" | "number" | "integer" | "boolean"; title?: string; enum?: Array<string | number | boolean> }>; required?: string[]; additionalProperties?: false };
export type HavenPluginCatalogEntry = { id: string; name: string; pluginId: string; slot: string | null; version: string; configSchema: HavenPluginConfigSchema | null; component: ComponentType<{ workspaceId: string | null; config: Record<string, unknown> }> | null };

export const pluginCatalog: readonly HavenPluginCatalogEntry[] = [
  { id: "watermark", name: "PDF watermark", pluginId: "haven-pdf-watermark", slot: "workspace_settings_tab", version: "1.1.0", configSchema: {"type":"object","properties":{"watermarkText":{"type":"string","title":"Unicode template: {workspace}, {recipient}, {issuedAt}, {identitySource}"},"opacity":{"type":"integer","title":"Opacity (%)","enum":[20,30,40,50]}},"required":["watermarkText"],"additionalProperties":false}, component: FrontendPlugin0Module0 },
];

export const pluginModules = pluginCatalog.filter((plugin): plugin is HavenPluginCatalogEntry & { component: NonNullable<HavenPluginCatalogEntry["component"]> } => plugin.component !== null);

export function getPluginModule(id: string) {
  return pluginModules.find((plugin) => plugin.id === id);
}
