/** Shared predicate for direct access, listings and search counts/facets. Identifiers are trusted code, values are parameters. */
export function wipVisibilityCondition(file: string, actor: string): string {
  if (!/^[a-z_]+$/.test(file) || !/^(\$\d+|:[a-zA-Z]+)$/.test(actor)) throw new Error('Invalid SQL policy identifier');
  return `NOT EXISTS (
    SELECT 1 FROM workspace_preset_bindings cde_binding
    WHERE cde_binding.workspace_id=${file}.workspace_id AND cde_binding.is_active=true
    AND COALESCE(cde_binding.overrides->'informationManagement', cde_binding.schema_snapshot->'informationManagement')->>'restrictWipToTaskTeam'='true'
    AND COALESCE(${file}.state_key, COALESCE(cde_binding.overrides->'informationManagement', cde_binding.schema_snapshot->'informationManagement')->>'workingState')
      =COALESCE(cde_binding.overrides->'informationManagement', cde_binding.schema_snapshot->'informationManagement')->>'workingState'
    AND NOT (
      ${actor}::uuid IS NOT NULL AND (
        ${file}.created_by=${actor}::uuid
        OR EXISTS (SELECT 1 FROM workspace_members cde_admin WHERE cde_admin.workspace_id=${file}.workspace_id AND cde_admin.user_id=${actor}::uuid AND cde_admin.role IN ('owner','workspace_admin'))
        OR EXISTS (
          SELECT 1 FROM file_metadata_values cde_value
          JOIN metadata_schemas cde_field ON cde_field.id=cde_value.schema_field_id AND cde_field.workspace_id=${file}.workspace_id AND cde_field.field_key='task_team' AND cde_field.deleted_at IS NULL
          JOIN project_teams cde_team ON cde_team.workspace_id=${file}.workspace_id AND cde_team.code=cde_value.value_text AND cde_team.is_active=true
          JOIN project_organizations cde_org ON cde_org.id=cde_team.organization_id AND cde_org.workspace_id=cde_team.workspace_id AND cde_org.is_active=true
          JOIN project_team_members cde_member ON cde_member.team_id=cde_team.id AND cde_member.workspace_id=cde_team.workspace_id AND cde_member.user_id=${actor}::uuid
          WHERE cde_value.file_id=${file}.id
        )
      )
    )
  )`;
}
