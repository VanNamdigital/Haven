import { expect, test } from '@playwright/test';
import { reconcilePluginCatalog } from '../src/features/presets/pluginCatalog';

const catalog = [{ id: 'panel', pluginId: 'example', pluginName: 'Example', name: 'Panel', version: '1.0.0' }];

test('preset choices require the same installed and bundled plugin version', () => {
  expect(reconcilePluginCatalog(catalog, catalog).items).toEqual(catalog);
  expect(reconcilePluginCatalog(catalog, []).unavailable).toEqual(['panel']);
  expect(reconcilePluginCatalog(catalog, [{ ...catalog[0], version: '2.0.0' }]).items).toEqual([]);
  expect(reconcilePluginCatalog(catalog, [{ ...catalog[0], pluginId: 'shadow' }]).items).toEqual([]);
  expect(catalog[0].id).toBe('panel');
});
