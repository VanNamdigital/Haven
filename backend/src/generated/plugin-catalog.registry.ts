export type PluginConfigSchema = { type: "object"; properties?: Record<string, { type: "string" | "number" | "integer" | "boolean"; title?: string; enum?: Array<string | number | boolean> }>; required?: string[]; additionalProperties?: false };
export type PluginCatalogEntry = { id: string; name: string; pluginId: string; pluginName: string; version: string; slot?: string; configSchema?: PluginConfigSchema };

export const pluginCatalog: readonly PluginCatalogEntry[] = [
  {
    "id": "watermark",
    "name": "PDF watermark",
    "slot": "workspace_settings_tab",
    "configSchema": {
      "type": "object",
      "properties": {
        "watermarkText": {
          "type": "string",
          "title": "Unicode template: {workspace}, {recipient}, {issuedAt}, {identitySource}"
        },
        "opacity": {
          "type": "integer",
          "title": "Opacity (%)",
          "enum": [
            20,
            30,
            40,
            50
          ]
        }
      },
      "required": [
        "watermarkText"
      ],
      "additionalProperties": false
    },
    "pluginId": "haven-pdf-watermark",
    "pluginName": "PDF watermark",
    "version": "1.1.0"
  }
];

export function findPluginCatalogEntry(id: string): PluginCatalogEntry | undefined {
  return pluginCatalog.find((module) => module.id === id);
}
