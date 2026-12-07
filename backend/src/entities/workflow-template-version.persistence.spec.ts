import { describe, expect, test } from '@jest/globals';
import { getMetadataArgsStorage } from 'typeorm';
import { WorkflowInstanceEntity } from './workflow-instance.entity';
import { WorkflowTemplateEntity } from './workflow-template.entity';
import { WorkflowTemplateVersionEntity } from './workflow-template-version.entity';

type VersioningEntity =
  | typeof WorkflowTemplateEntity
  | typeof WorkflowTemplateVersionEntity
  | typeof WorkflowInstanceEntity;

function columnOptions(target: VersioningEntity, propertyName: string) {
  const column = getMetadataArgsStorage().columns.find(
    (entry) => entry.target === target && entry.propertyName === propertyName,
  );

  expect(column).toBeDefined();
  return column!.options;
}

describe('workflow template version persistence', () => {
  test('binds instances to an append-only JSON snapshot version', () => {
    const metadata = getMetadataArgsStorage();

    expect(
      metadata.tables.find((entry) => entry.target === WorkflowTemplateVersionEntity)?.name,
    ).toBe('workflow_template_versions');
    expect(columnOptions(WorkflowTemplateEntity, 'currentVersion')).toMatchObject({
      name: 'current_version',
      type: 'int',
      default: 1,
    });
    expect(columnOptions(WorkflowTemplateVersionEntity, 'snapshot')).toMatchObject({
      type: 'jsonb',
    });
    expect(columnOptions(WorkflowTemplateVersionEntity, 'versionNumber')).toMatchObject({
      name: 'version_number',
      type: 'int',
    });
    expect(columnOptions(WorkflowInstanceEntity, 'workflowTemplateVersionId')).toMatchObject({
      name: 'workflow_template_version_id',
      type: 'uuid',
      nullable: true,
    });
    expect(
      metadata.indices.some(
        (entry) =>
          entry.target === WorkflowTemplateVersionEntity &&
          entry.name === 'uq_workflow_template_versions_template_number' &&
          entry.unique === true,
      ),
    ).toBe(true);
  });
});
