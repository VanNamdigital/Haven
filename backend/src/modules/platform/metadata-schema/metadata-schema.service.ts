import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import {
  MetadataFieldSource,
  MetadataFieldType,
  MetadataSchemaEntity,
} from '@entities/metadata-schema.entity';
import {
  CreateMetadataFieldDto,
  MetadataFieldDto,
  UpdateMetadataFieldDto,
  isMetadataFieldType,
} from './dto-metadata-schema';

@Injectable()
export class MetadataSchemaService {
  constructor(
    @InjectRepository(MetadataSchemaEntity)
    private readonly schemaRepository: Repository<MetadataSchemaEntity>,
  ) {}

  async listFields(workspaceId: string): Promise<{ fields: MetadataFieldDto[] }> {
    const rows = await this.schemaRepository.find({
      where: { workspaceId, deletedAt: IsNull() },
      order: { displayOrder: 'ASC', fieldKey: 'ASC' },
    });
    return { fields: rows.map((row) => this.toDto(row)) };
  }

  async createField(
    workspaceId: string,
    dto: CreateMetadataFieldDto,
  ): Promise<MetadataFieldDto> {
    const fieldType = this.requireFieldType(dto.fieldType);
    const existing = await this.schemaRepository.findOne({
      where: { workspaceId, fieldKey: dto.fieldKey },
    });
    if (existing && !existing.deletedAt) {
      throw new ConflictException({
        message: `fieldKey '${dto.fieldKey}' already exists in this workspace.`,
        errorCode: 'METADATA_FIELD_KEY_DUPLICATE',
        suggestedAction: 'Choose a different fieldKey.',
      });
    }

    const source: MetadataFieldSource = 'WORKSPACE';
    const entity = this.schemaRepository.create({
      workspaceId,
      presetBindingId: null,
      fieldKey: dto.fieldKey,
      fieldLabel: dto.fieldLabel,
      fieldType,
      required: dto.required ?? false,
      config: dto.config ?? {},
      displayOrder: dto.displayOrder ?? 0,
      searchable: dto.searchable ?? true,
      aiHint: dto.aiHint ?? null,
      source,
      deletedAt: null,
    });

    // If a soft-deleted row occupies the unique key, revive it with the new definition.
    if (existing && existing.deletedAt) {
      Object.assign(existing, entity, { id: existing.id, deletedAt: null });
      const revived = await this.schemaRepository.save(existing);
      return this.toDto(revived);
    }

    const saved = await this.schemaRepository.save(entity);
    return this.toDto(saved);
  }

  async updateField(
    workspaceId: string,
    fieldId: string,
    dto: UpdateMetadataFieldDto,
  ): Promise<MetadataFieldDto> {
    const field = await this.requireActiveField(workspaceId, fieldId);
    if (dto.fieldType !== undefined) {
      field.fieldType = this.requireFieldType(dto.fieldType);
    }
    if (dto.fieldLabel !== undefined) field.fieldLabel = dto.fieldLabel;
    if (dto.required !== undefined) field.required = dto.required;
    if (dto.config !== undefined) field.config = dto.config;
    if (dto.displayOrder !== undefined) field.displayOrder = dto.displayOrder;
    if (dto.searchable !== undefined) field.searchable = dto.searchable;
    if (dto.aiHint !== undefined) field.aiHint = dto.aiHint;
    const saved = await this.schemaRepository.save(field);
    return this.toDto(saved);
  }

  /** Soft-delete: values remain for audit; hard delete only when none reference the field. */
  async deleteField(workspaceId: string, fieldId: string): Promise<void> {
    const field = await this.requireActiveField(workspaceId, fieldId);
    field.deletedAt = new Date();
    await this.schemaRepository.save(field);
  }

  async requireActiveField(workspaceId: string, fieldId: string): Promise<MetadataSchemaEntity> {
    const field = await this.schemaRepository.findOne({
      where: { id: fieldId, workspaceId, deletedAt: IsNull() },
    });
    if (!field) {
      throw new NotFoundException({
        message: 'Metadata schema field not found.',
        errorCode: 'METADATA_FIELD_NOT_FOUND',
        suggestedAction: 'Refresh the schema and retry.',
      });
    }
    return field;
  }

  private requireFieldType(value: string): MetadataFieldType {
    if (!isMetadataFieldType(value)) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        message: `Invalid fieldType '${value}'.`,
        errorCode: 'METADATA_FIELD_TYPE_INVALID',
        suggestedAction: 'Use one of: text, number, select, multi_select, date, user, file_ref, checkbox.',
        violations: [
          {
            fieldKey: 'fieldType',
            code: 'TYPE_MISMATCH',
            message: `Invalid fieldType '${value}'.`,
          },
        ],
      });
    }
    return value;
  }

  private toDto(row: MetadataSchemaEntity): MetadataFieldDto {
    return {
      id: row.id,
      fieldKey: row.fieldKey,
      fieldLabel: row.fieldLabel,
      fieldType: row.fieldType,
      required: row.required,
      config: row.config ?? {},
      displayOrder: row.displayOrder,
      searchable: row.searchable,
      aiHint: row.aiHint,
      source: row.source,
    };
  }
}
