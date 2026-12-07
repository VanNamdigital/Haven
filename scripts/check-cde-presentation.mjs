import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

export async function checkCdePresentation(owner, root) {
  const require = createRequire(import.meta.url);
  const { CdePresentationLocalization2180000000000: Migration } = require(path.join(root, 'backend/dist/migrations/2180000000000-CdePresentationLocalization'));
  const { CDE_PRESENTATION_UPDATES: updates } = require(path.join(root, 'backend/dist/migrations/data/cde-presentation-v2.snapshot'));
  const runner = owner.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    const fingerprints = () => runner.query(`SELECT
      (SELECT md5(coalesce(string_agg(row_to_json(b)::text,'|' ORDER BY id),'')) FROM workspace_preset_bindings b) AS bindings,
      (SELECT md5(coalesce(string_agg(row_to_json(m)::text,'|' ORDER BY id),'')) FROM metadata_schemas m) AS metadata,
      (SELECT md5(coalesce(string_agg((schema-'i18n')::text,'|' ORDER BY id),'')) FROM preset_definitions) AS rules`);
    const before = await fingerprints();
    const migration = new Migration();
    await migration.down(runner);
    await migration.up(runner);
    for (const patch of updates) {
      const [row] = await runner.query('SELECT name,description,schema FROM preset_definitions WHERE key=$1 AND semver=$2', [patch.key, patch.semver]);
      for (const [key, entry] of Object.entries(patch.entries)) {
        assert.deepEqual(row.schema.i18n.entries[key], entry);
        assert.deepEqual(Object.keys(entry.translations).sort(), ['en','ru','vi-VN','zh-CN']);
        assert.ok(Object.values(entry.translations).every(value => value.trim().length));
      }
      assert.equal(row.schema.i18n.entries.name.source, row.name);
      assert.equal(row.schema.i18n.entries.description.source, row.description);
    }
    const rows = () => runner.query("SELECT id,schema FROM preset_definitions WHERE semver='2.0.0' ORDER BY id");
    const first = await rows();
    await migration.up(runner);
    assert.deepEqual(await rows(), first);
    const custom = { source: updates[0].entries.description.source, translations: { en: 'Custom project description' } };
    await runner.query("UPDATE preset_definitions SET schema=jsonb_set(schema,'{i18n,entries,description}',$1::jsonb) WHERE key=$2 AND semver='2.0.0'", [JSON.stringify(custom), updates[0].key]);
    await migration.down(runner);
    await migration.up(runner);
    const [row] = await runner.query("SELECT schema->'i18n'->'entries'->'description' AS entry FROM preset_definitions WHERE key=$1 AND semver='2.0.0'", [updates[0].key]);
    assert.deepEqual(row.entry, custom);
    assert.deepEqual(await fingerprints(), before);
    return ['ISO/TCVN names, descriptions and VN labels cover four locales; migration is idempotent, preserves edited translations and leaves project snapshots/rules/metadata unchanged'];
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
  }
}
