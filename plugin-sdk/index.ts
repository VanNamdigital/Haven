export type HavenPluginPermission = string;

export type HavenPluginManifest = {
  formatVersion: 1;
  id: string;
  version: string;
  name: string;
  description?: string;
  author: string;
  license: string;
  havenPluginApi: string;
  compatibility: {
    haven: string;
  };
  entrypoints: {
    backend?: string;
    frontend?: string;
    entities?: string;
    migrations?: string;
  };
  permissions: HavenPluginPermission[];
  modules: Array<{
    id: string;
    name: string;
    slot?: string;
    /** Named React export from the frontend entrypoint; omitted means default. */
    componentExport?: string;
    configSchema?: {
      type: 'object';
      properties?: Record<string, {
        type: 'string' | 'number' | 'integer' | 'boolean';
        title?: string;
        enum?: Array<string | number | boolean>;
      }>;
      required?: string[];
      additionalProperties?: false;
    };
  }>;
  files: Record<string, string>;
};

export type HavenPluginSourceManifest = Omit<HavenPluginManifest, 'files'> & {
  files?: Record<string, never>;
  sourceFiles: Array<{
    path: string;
    targets: Array<'backend' | 'frontend' | 'entities' | 'migrations'>;
  }>;
};
