import { describe, expect, it } from '@jest/globals';
import { UnprocessableEntityException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { FileEntity } from '@entities/file.entity';
import { FileMetadataValueEntity } from '@entities/file-metadata-value.entity';
import { MetadataSchemaEntity } from '@entities/metadata-schema.entity';
import { MetadataValueService } from './metadata-value.service';

const workspaceId = 'ws-1';
const fileId = 'file-1';
const actor = { id: 'user-1' };

function makeSchema(fields: Array<Partial<MetadataSchemaEntity>>): MetadataSchemaEntity[] {
  return fields.map((field, index) =>
    ({
      id: `field-${index + 1}`,
      workspaceId,
      presetBindingId: null,
      fieldKey: 'text',
      fieldLabel: 'Field',
      fieldType: 'text',
      required: false,
      config: {},
      displayOrder: index,
      searchable: true,
      aiHint: null,
      source: 'WORKSPACE',
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...field,
    }) as MetadataSchemaEntity,
  );
}

function setup(schemaFields: Array<Partial<MetadataSchemaEntity>>) {
  const schema = makeSchema(schemaFields);
  const valueRows: FileMetadataValueEntity[] = [];
  const files = [{ id: fileId, workspaceId }] as FileEntity[];

  const valueRepository = {
    async find(options: { where: { fileId: string } }) {
      return valueRows.filter((row) => row.fileId === options.where.fileId);
    },
    create(value: Partial<FileMetadataValueEntity>) {
      return {
        id: `value-${valueRows.length + 1}`,
        valueText: null,
        valueNumber: null,
        valueDate: null,
        valueUserId: null,
        valueJson: null,
        updatedBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...value,
      } as FileMetadataValueEntity;
    },
    async save(value: FileMetadataValueEntity) {
      const idx = valueRows.findIndex((row) => row.id === value.id);
      if (idx >= 0) valueRows[idx] = value;
      else valueRows.push(value);
      return value;
    },
  } as unknown as Repository<FileMetadataValueEntity>;

  const schemaRepository = {
    async find(options: { where: { workspaceId: string; deletedAt: unknown } }) {
      return schema.filter(
        (row) =>
          row.workspaceId === options.where.workspaceId &&
          (options.where.deletedAt !== null || row.deletedAt === null),
      );
    },
  } as unknown as Repository<MetadataSchemaEntity>;

  const fileRepository = {
    async findOne(options: { where: { id: string } }) {
      return files.find((file) => file.id === options.where.id) ?? null;
    },
  } as unknown as Repository<FileEntity>;

  return {
    service: new MetadataValueService(valueRepository, schemaRepository, fileRepository),
    valueRows,
  };
}

describe('MetadataValueService', () => {
  it('coerces and stores typed values', async () => {
    const { service, valueRows } = setup([
      { fieldKey: 'revision', fieldLabel: 'Revision', fieldType: 'number', required: true },
      { fieldKey: 'discipline', fieldLabel: 'Discipline', fieldType: 'select', required: true },
    ]);

    const result = await service.setFileMetadata(
      fileId,
      { revision: 3, discipline: 'Architecture' },
      actor,
    );

    expect(result.completeness).toEqual({ requiredTotal: 2, requiredFilled: 2 });
    expect(valueRows).toHaveLength(2);
    expect(valueRows.find((row) => row.valueNumber !== null)?.valueNumber).toBe('3');
    expect(valueRows.find((row) => row.valueText === 'Architecture')).toBeTruthy();
  });

  it('rejects required missing fields with 422 violations', async () => {
    const { service } = setup([
      { fieldKey: 'discipline', fieldLabel: 'Lĩnh vực', fieldType: 'text', required: true },
    ]);

    await expect(service.setFileMetadata(fileId, {}, actor)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it('rejects type mismatch', async () => {
    const { service } = setup([
      { fieldKey: 'revision', fieldLabel: 'Revision', fieldType: 'number', required: false },
    ]);

    await expect(
      service.setFileMetadata(fileId, { revision: 'not-a-number' }, actor),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('enforces configured patterns and select options', async () => {
    const { service } = setup([
      { fieldKey: 'revision', fieldLabel: 'Revision', fieldType: 'text', config: { pattern: '^(P\\d{2}(\\.\\d{2})?|C\\d{2})$' } },
      { fieldKey: 'suitability', fieldLabel: 'Suitability', fieldType: 'select', config: { options: ['S0', 'S1', 'A1'] } },
    ]);

    await expect(service.setFileMetadata(fileId, { revision: 'bad', suitability: 'S9' }, actor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(service.setFileMetadata(fileId, { revision: 'P01.02', suitability: 'A1' }, actor))
      .resolves.toMatchObject({ completeness: { requiredTotal: 0, requiredFilled: 0 } });
  });

  it('enforces pattern validators declared by preset fields', async () => {
    const { service } = setup([
      {
        fieldKey: 'sequence_number',
        fieldLabel: 'Sequence Number',
        fieldType: 'text',
        config: { validators: [{ type: 'pattern', config: { pattern: '^\\d{4,6}$' } }] },
      },
    ]);

    await expect(service.setFileMetadata(fileId, { sequence_number: '12' }, actor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(service.setFileMetadata(fileId, { sequence_number: '000123' }, actor))
      .resolves.toMatchObject({ completeness: { requiredTotal: 0, requiredFilled: 0 } });
  });

  it('reports required completeness on get', async () => {
    const { service } = setup([
      { fieldKey: 'a', fieldLabel: 'A', fieldType: 'text', required: true },
      { fieldKey: 'b', fieldLabel: 'B', fieldType: 'text', required: true },
    ]);

    const empty = await service.getFileMetadata(fileId);
    expect(empty.completeness).toEqual({ requiredTotal: 2, requiredFilled: 0 });

    await service.setFileMetadata(fileId, { a: 'x', b: 'y' }, actor);
    const filled = await service.getFileMetadata(fileId);
    expect(filled.completeness).toEqual({ requiredTotal: 2, requiredFilled: 2 });
  });

  it('returns WARNING violations from upload hook without throwing', async () => {
    const { service } = setup([
      { fieldKey: 'discipline', fieldLabel: 'Lĩnh vực', fieldType: 'text', required: true },
      { fieldKey: 'optional', fieldLabel: 'Optional', fieldType: 'text', required: false },
    ]);

    const warnings = await service.checkRequiredOnUpload(workspaceId, fileId);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ fieldKey: 'discipline', code: 'REQUIRED' });
    expect(warnings[0].message).toContain('Lĩnh vực');
  });

  it('upload hook is silent when required fields are filled', async () => {
    const { service } = setup([
      { fieldKey: 'discipline', fieldLabel: 'Lĩnh vực', fieldType: 'text', required: true },
    ]);
    await service.setFileMetadata(fileId, { discipline: 'Architecture' }, actor);
    const warnings = await service.checkRequiredOnUpload(workspaceId, fileId);
    expect(warnings).toEqual([]);
  });
});
