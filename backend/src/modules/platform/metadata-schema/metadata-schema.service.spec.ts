import { describe, expect, it } from '@jest/globals';
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { MetadataSchemaEntity } from '@entities/metadata-schema.entity';
import { MetadataSchemaService } from './metadata-schema.service';

type SchemaRow = MetadataSchemaEntity;

function makeRepo(rows: SchemaRow[] = []): {
  repo: Repository<MetadataSchemaEntity>;
  store: SchemaRow[];
} {
  const store = [...rows];
  const repo = {
    async find(options: { where: { workspaceId: string; deletedAt: unknown } }) {
      const deletedAtIsNull =
        options.where.deletedAt === null ||
        (options.where.deletedAt !== null &&
          typeof options.where.deletedAt === 'object' &&
          '_type' in (options.where.deletedAt as object));
      return store.filter(
        (row) =>
          row.workspaceId === options.where.workspaceId &&
          (!deletedAtIsNull || row.deletedAt === null),
      );
    },
    async findOne(options: { where: Record<string, unknown> }) {
      return (
        store.find((row) =>
          Object.entries(options.where).every(([key, value]) => {
            const cell = (row as unknown as Record<string, unknown>)[key];
            if (value === null) return cell === null;
            if (value && typeof value === 'object' && '_type' in (value as object)) {
              // TypeORM IsNull() operator
              return cell === null;
            }
            return cell === value;
          }),
        ) ?? null
      );
    },
    create(value: Partial<MetadataSchemaEntity>) {
      return {
        id: 'generated-id',
        presetBindingId: null,
        required: false,
        config: {},
        displayOrder: 0,
        searchable: true,
        aiHint: null,
        source: 'WORKSPACE',
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...value,
      } as MetadataSchemaEntity;
    },
    async save(value: MetadataSchemaEntity) {
      const idx = store.findIndex((row) => row.id === value.id);
      if (idx >= 0) store[idx] = value;
      else store.push(value);
      return value;
    },
  } as unknown as Repository<MetadataSchemaEntity>;
  return { repo, store };
}

describe('MetadataSchemaService', () => {
  it('creates a field and lists it', async () => {
    const { repo, store } = makeRepo();
    const service = new MetadataSchemaService(repo);

    const created = await service.createField(
      'ws-1',
      {
        fieldKey: 'discipline',
        fieldLabel: 'Lĩnh vực',
        fieldType: 'select',
        required: true,
        config: { options: ['Architecture'] },
        displayOrder: 1,
      },
    );

    expect(created.fieldKey).toBe('discipline');
    expect(created.fieldType).toBe('select');
    expect(store).toHaveLength(1);

    const listed = await service.listFields('ws-1');
    expect(listed.fields).toHaveLength(1);
    expect(listed.fields[0].fieldKey).toBe('discipline');
  });

  it('rejects duplicate fieldKey in the same workspace', async () => {
    const existing = {
      id: 'field-1',
      workspaceId: 'ws-1',
      fieldKey: 'discipline',
      fieldLabel: 'Lĩnh vực',
      fieldType: 'select',
      required: false,
      config: {},
      displayOrder: 0,
      searchable: true,
      aiHint: null,
      source: 'WORKSPACE',
      presetBindingId: null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as MetadataSchemaEntity;
    const { repo } = makeRepo([existing]);
    const service = new MetadataSchemaService(repo);

    await expect(
      service.createField(
        'ws-1',
        { fieldKey: 'discipline', fieldLabel: 'Dup', fieldType: 'text' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects invalid fieldType with 422 violations', async () => {
    const { repo } = makeRepo();
    const service = new MetadataSchemaService(repo);

    await expect(
      service.createField(
        'ws-1',
        { fieldKey: 'bad_type', fieldLabel: 'Bad', fieldType: 'invalid' },
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('updates non-key fields and keeps fieldKey immutable', async () => {
    const existing = {
      id: 'field-1',
      workspaceId: 'ws-1',
      fieldKey: 'discipline',
      fieldLabel: 'Old',
      fieldType: 'text',
      required: false,
      config: {},
      displayOrder: 0,
      searchable: true,
      aiHint: null,
      source: 'WORKSPACE',
      presetBindingId: null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as MetadataSchemaEntity;
    const { repo } = makeRepo([existing]);
    const service = new MetadataSchemaService(repo);

    const updated = await service.updateField('ws-1', 'field-1', {
      fieldLabel: 'New label',
      required: true,
    });

    expect(updated.fieldKey).toBe('discipline');
    expect(updated.fieldLabel).toBe('New label');
    expect(updated.required).toBe(true);
  });

  it('soft-deletes a field and excludes it from list', async () => {
    const existing = {
      id: 'field-1',
      workspaceId: 'ws-1',
      fieldKey: 'discipline',
      fieldLabel: 'Lĩnh vực',
      fieldType: 'text',
      required: false,
      config: {},
      displayOrder: 0,
      searchable: true,
      aiHint: null,
      source: 'WORKSPACE',
      presetBindingId: null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as MetadataSchemaEntity;
    const { repo, store } = makeRepo([existing]);
    const service = new MetadataSchemaService(repo);

    await service.deleteField('ws-1', 'field-1');
    expect(store[0].deletedAt).not.toBeNull();

    const listed = await service.listFields('ws-1');
    expect(listed.fields).toHaveLength(0);
  });

  it('throws NotFound for missing field', async () => {
    const { repo } = makeRepo();
    const service = new MetadataSchemaService(repo);
    await expect(service.updateField('ws-1', 'missing', { fieldLabel: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
