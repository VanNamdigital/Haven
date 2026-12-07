import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const migrationSource = readFileSync(
  join(__dirname, '1910000000000-WorkflowTemplateVersioning.ts'),
  'utf8',
);

describe('WorkflowTemplateVersioning migration rollback safety', () => {
  it('refuses a destructive down migration once immutable template data exists', () => {
    const downSource = migrationSource.slice(migrationSource.indexOf('async down'));

    expect(downSource).toContain('Cannot revert workflow template versioning while template version data exists');
    expect(downSource).toContain('workflow_template_version_id IS NOT NULL');
    expect(downSource).toContain('workflow_step_id IS NULL');
  });

  it('restores the pre-versioning non-null workflow step invariant before dropping schema', () => {
    const downSource = migrationSource.slice(migrationSource.indexOf('async down'));

    expect(downSource).toContain('ALTER COLUMN workflow_step_id SET NOT NULL');
    expect(downSource).toContain('ON DELETE RESTRICT');
  });
});
