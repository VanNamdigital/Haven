import { MigrationInterface, QueryRunner } from 'typeorm';
import { ISO_19650_CDE_PRESET } from './data/iso-19650-cde-v1.1.snapshot';

export class UpdateIso19650PresetSchema1970000000001 implements MigrationInterface {
  name = 'UpdateIso19650PresetSchema1970000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `
      UPDATE preset_definitions
      SET status = 'ARCHIVED'::varchar
      WHERE key = $1::varchar
        AND semver = '1.0.0'::varchar
        AND is_system = true
        AND status = 'PUBLISHED'::varchar
      `,
      [ISO_19650_CDE_PRESET.key],
    );

    await queryRunner.query(
      `
      INSERT INTO preset_definitions (key, name, description, semver, schema, status, is_system, created_by)
      SELECT $1::varchar, $2::varchar, $3::text, $4::varchar, $5::jsonb, 'PUBLISHED'::varchar, true, NULL
      WHERE NOT EXISTS (
        SELECT 1 FROM preset_definitions
        WHERE key = $1::varchar AND semver = $4::varchar
      )
      `,
      [
        ISO_19650_CDE_PRESET.key,
        ISO_19650_CDE_PRESET.name,
        ISO_19650_CDE_PRESET.description,
        ISO_19650_CDE_PRESET.semver,
        JSON.stringify(ISO_19650_CDE_PRESET.schema),
      ],
    );

    await queryRunner.query(
      `
      WITH prior_bindings AS (
        UPDATE workspace_preset_bindings binding
        SET is_active = false, unbound_at = now(), updated_at = now()
        FROM preset_definitions preset
        WHERE binding.preset_id = preset.id
          AND binding.is_active = true
          AND preset.key = $1::varchar
          AND preset.semver = '1.0.0'::varchar
          AND preset.is_system = true
        RETURNING binding.id, binding.workspace_id, binding.overrides, binding.source, binding.bound_by
      ), next_bindings AS (
        INSERT INTO workspace_preset_bindings (
          workspace_id, preset_id, preset_semver, schema_snapshot, overrides,
          source, is_active, bound_by, bound_at, unbound_at, created_at, updated_at
        )
        SELECT prior.workspace_id, preset.id, preset.semver, preset.schema, prior.overrides,
          prior.source, true, prior.bound_by, now(), NULL, now(), now()
        FROM prior_bindings prior
        JOIN preset_definitions preset
          ON preset.key = $1::varchar AND preset.semver = $2::varchar AND preset.is_system = true
        RETURNING id, workspace_id
      )
      UPDATE workspaces workspace
      SET active_preset_binding_id = next.id, updated_at = now()
      FROM next_bindings next
      WHERE workspace.id = next.workspace_id
      `,
      [ISO_19650_CDE_PRESET.key, ISO_19650_CDE_PRESET.semver],
    );

    await queryRunner.query(
      `
      UPDATE metadata_schemas metadata
      SET deleted_at = now(), updated_at = now()
      WHERE metadata.source = 'PRESET'
        AND metadata.deleted_at IS NULL
        AND metadata.preset_binding_id IN (
          SELECT prior.id
          FROM workspace_preset_bindings prior
          JOIN preset_definitions preset ON preset.id = prior.preset_id
          JOIN workspaces workspace ON workspace.id = prior.workspace_id
          JOIN workspace_preset_bindings active_binding
            ON active_binding.id = workspace.active_preset_binding_id
            AND active_binding.workspace_id = workspace.id
            AND active_binding.preset_semver = $2::varchar
            AND active_binding.is_active = true
          WHERE preset.key = $1::varchar
            AND prior.preset_semver = '1.0.0'::varchar
            AND prior.is_active = false
        )
      `,
      [ISO_19650_CDE_PRESET.key, ISO_19650_CDE_PRESET.semver],
    );

    await queryRunner.query(
      `
      INSERT INTO metadata_schemas (
        workspace_id, preset_binding_id, field_key, field_label, field_type,
        required, config, display_order, searchable, ai_hint, source, deleted_at,
        created_at, updated_at
      )
      SELECT binding.workspace_id, binding.id, field->>'key', field->>'label', field->>'type',
        COALESCE((field->>'required')::boolean, false), COALESCE(field->'config', '{}'::jsonb),
        COALESCE((field->>'displayOrder')::integer, item.ordinality::integer - 1),
        true, field->>'aiHint', 'PRESET', NULL, now(), now()
      FROM workspace_preset_bindings binding
      JOIN preset_definitions preset ON preset.id = binding.preset_id
      CROSS JOIN LATERAL jsonb_array_elements(binding.schema_snapshot->'metadataSchema')
        WITH ORDINALITY AS item(field, ordinality)
      WHERE preset.key = $1::varchar
        AND binding.preset_semver = $2::varchar
        AND binding.is_active = true
      ON CONFLICT (workspace_id, field_key) DO UPDATE
      SET preset_binding_id = EXCLUDED.preset_binding_id,
          field_label = EXCLUDED.field_label,
          field_type = EXCLUDED.field_type,
          required = EXCLUDED.required,
          config = EXCLUDED.config,
          display_order = EXCLUDED.display_order,
          searchable = EXCLUDED.searchable,
          ai_hint = EXCLUDED.ai_hint,
          source = 'PRESET',
          deleted_at = NULL,
          updated_at = now()
      WHERE metadata_schemas.source = 'PRESET'
      `,
      [ISO_19650_CDE_PRESET.key, ISO_19650_CDE_PRESET.semver],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    void queryRunner;
  }
}
