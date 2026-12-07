import type { DynamicModule, Type } from '@nestjs/common';
import BackendPlugin0 from './plugins/haven-pdf-watermark/backend/index';

export type HavenBackendPluginModule = Type<unknown> | DynamicModule;

export const pluginModules: readonly HavenBackendPluginModule[] = [
  BackendPlugin0,
];
