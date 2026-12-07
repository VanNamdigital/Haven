import type { MigrationInterface, QueryRunner } from 'typeorm';
import { isDeepStrictEqual } from 'node:util';
import type { PresetLocalization, PresetSchema } from '../modules/platform/presets/preset-types';
import { CDE_PRESENTATION_UPDATES } from './data/cde-presentation-v2.snapshot';

type Entry = PresetLocalization['entries'][string];

/** Only presentation dictionaries change; project bindings and rules stay pinned. */
export class CdePresentationLocalization2180000000000 implements MigrationInterface {
  name = 'CdePresentationLocalization2180000000000';

  private async apply(runner: QueryRunner, reverse: boolean) {
    for (const patch of CDE_PRESENTATION_UPDATES) {
      const rows = await runner.query(
        'SELECT id,schema FROM preset_definitions WHERE key=$1 AND semver=$2 AND is_system=true FOR UPDATE',
        [patch.key, patch.semver],
      ) as Array<{ id: string; schema: PresetSchema }>;
      for (const row of rows) {
        const entries: Record<string, Entry> = { ...row.schema.i18n?.entries };
        const previous = patch.previousEntries as Record<string, Entry | null>;
        for (const [path, next] of Object.entries(patch.entries)) {
          if (reverse) {
            if (!isDeepStrictEqual(entries[path], next)) continue;
            if (previous[path]) entries[path] = previous[path]!;
            else delete entries[path];
          } else if (!entries[path] || isDeepStrictEqual(entries[path], previous[path])) {
            entries[path] = next;
          }
        }
        await runner.query(
          "UPDATE preset_definitions SET schema=jsonb_set(schema,'{i18n}',$2::jsonb,true) WHERE id=$1",
          [row.id, JSON.stringify({ ...row.schema.i18n, entries })],
        );
      }
    }
  }

  up(runner: QueryRunner) { return this.apply(runner, false); }
  down(runner: QueryRunner) { return this.apply(runner, true); }
}
