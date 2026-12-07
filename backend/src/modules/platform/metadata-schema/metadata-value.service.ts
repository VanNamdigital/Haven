import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  Inject,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { FILE_POLICY_PORT, type FilePolicyPort, AUDIT_SINK, type AuditSink } from '@platform/ports';
import { FileEntity } from '@entities/file.entity';
import { FileMetadataValueEntity } from '@entities/file-metadata-value.entity';
import {
  MetadataFieldType,
  MetadataSchemaEntity,
} from '@entities/metadata-schema.entity';
import {
  FileMetadataResponseDto,
  MetadataFieldValueDto,
  MetadataViolationDto,
} from './dto-metadata-schema';

@Injectable()
export class MetadataValueService {
  constructor(
    @InjectRepository(FileMetadataValueEntity)
    private readonly valueRepository: Repository<FileMetadataValueEntity>,
    @InjectRepository(MetadataSchemaEntity)
    private readonly schemaRepository: Repository<MetadataSchemaEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort,
    @Optional() @Inject(AUDIT_SINK) private readonly audit?: AuditSink,
  ) {}

  async getFileMetadata(fileId: string): Promise<FileMetadataResponseDto> {
    const file = await this.requireFile(fileId);
    const schema = await this.activeSchema(file.workspaceId);
    const values = await this.valueRepository.find({ where: { fileId } });
    return this.buildResponse(fileId, schema, values);
  }

  async setFileMetadata(
    fileId: string,
    values: Record<string, unknown>,
    actor: { id: string },
  ): Promise<FileMetadataResponseDto> {
    if (this.dataSource) return this.dataSource.transaction(manager => this.writeMetadata(fileId, values, actor, manager));
    return this.writeMetadata(fileId, values, actor);
  }

  private async writeMetadata(fileId: string, values: Record<string, unknown>, actor: { id: string }, manager?: EntityManager): Promise<FileMetadataResponseDto> {
    const valueRepository = manager?.getRepository(FileMetadataValueEntity) ?? this.valueRepository;
    const fileRepository = manager?.getRepository(FileEntity) ?? this.fileRepository;
    const file = manager ? await fileRepository.findOne({ where: { id: fileId, isDeleted: false }, lock: { mode: 'pessimistic_write' } }) : await this.requireFile(fileId);
    if (!file) throw new NotFoundException('File not found.');
    await this.filePolicy?.assertWritable(file);
    const schema = await this.activeSchema(file.workspaceId);
    const violations = this.validateValues(schema, values);
    if (violations.length > 0) {
      throw this.violationsException(violations);
    }

    const existing = await valueRepository.find({ where: { fileId } });
    const byFieldKey = new Map(existing.map((row) => [row.schemaFieldId, row]));
    const schemaByKey = new Map(schema.map((field) => [field.fieldKey, field]));

    for (const [fieldKey, rawValue] of Object.entries(values)) {
      const field = schemaByKey.get(fieldKey);
      if (!field) continue;
      let row = byFieldKey.get(field.id);
      if (!row) {
        row = valueRepository.create({
          fileId,
          schemaFieldId: field.id,
          valueText: null,
          valueNumber: null,
          valueDate: null,
          valueUserId: null,
          valueJson: null,
          updatedBy: actor.id,
        });
      }
      this.applyValue(row, field.fieldType, rawValue);
      row.updatedBy = actor.id;
      await valueRepository.save(row);
      byFieldKey.set(field.id, row);
    }

    if (manager) await fileRepository.update(fileId, { updatedAt: new Date(), metadataVersion: (file.metadataVersion ?? 0) + 1 });
    await this.audit?.log({ workspaceId: file.workspaceId, userId: actor.id, action: 'file.metadata.update', resourceType: 'file', resourceId: fileId, details: { fieldKeys: Object.keys(values), metadataVersion: (file.metadataVersion ?? 0) + 1 } }, manager);
    const savedRows = await valueRepository.find({ where: { fileId } });
    return this.buildResponse(fileId, schema, savedRows);
  }

  /**
   * Post-AV, pre-finalize required-field check.
   * Phase 1: returns WARNING violations and never blocks (preserves existing tests).
   */
  async checkRequiredOnUpload(
    workspaceId: string,
    fileId: string,
    providedValues: Record<string, unknown> = {},
  ): Promise<MetadataViolationDto[]> {
    const schema = await this.activeSchema(workspaceId);
    const required = schema.filter((field) => field.required);
    if (required.length === 0) return [];

    const existing = fileId
      ? await this.valueRepository.find({ where: { fileId } })
      : [];
    const existingByKey = new Map<string, unknown>();
    const schemaById = new Map(schema.map((field) => [field.id, field]));
    for (const row of existing) {
      const field = schemaById.get(row.schemaFieldId);
      if (field) existingByKey.set(field.fieldKey, this.readValue(row));
    }

    const violations: MetadataViolationDto[] = [];
    for (const field of required) {
      const provided = Object.prototype.hasOwnProperty.call(providedValues, field.fieldKey)
        ? providedValues[field.fieldKey]
        : existingByKey.get(field.fieldKey);
      if (this.isEmptyValue(provided)) {
        violations.push({
          fieldKey: field.fieldKey,
          code: 'REQUIRED',
          message: `Trường '${field.fieldLabel}' là bắt buộc`,
        });
      }
    }
    return violations;
  }

  private validateValues(
    schema: MetadataSchemaEntity[],
    values: Record<string, unknown>,
  ): MetadataViolationDto[] {
    const violations: MetadataViolationDto[] = [];
    const schemaByKey = new Map(schema.map((field) => [field.fieldKey, field]));

    for (const field of schema) {
      const provided = Object.prototype.hasOwnProperty.call(values, field.fieldKey)
        ? values[field.fieldKey]
        : undefined;
      if (field.required && this.isEmptyValue(provided)) {
        violations.push({
          fieldKey: field.fieldKey,
          code: 'REQUIRED',
          message: `Trường '${field.fieldLabel}' là bắt buộc`,
        });
        continue;
      }
      if (provided === undefined || this.isEmptyValue(provided)) continue;
      const coerced = this.coerceValue(field.fieldType, provided);
      if (coerced === undefined) {
        violations.push({
          fieldKey: field.fieldKey,
          code: 'TYPE_MISMATCH',
          message: `Giá trị của '${field.fieldLabel}' không đúng kiểu ${field.fieldType}`,
        });
        continue;
      }
      const pattern = field.config?.pattern;
      if (typeof pattern === 'string') {
        let matches = false;
        try {
          matches = new RegExp(pattern).test(String(coerced));
        } catch {
          matches = false;
        }
        if (!matches) {
          violations.push({
            fieldKey: field.fieldKey,
            code: 'VALIDATOR_FAILED',
            message: `Giá trị của '${field.fieldLabel}' không đúng định dạng.`,
          });
          continue;
        }
      }
      const options = field.config?.options;
      if (Array.isArray(options)) {
        const selected = Array.isArray(coerced) ? coerced : [coerced];
        if (selected.some((value) => !options.includes(value))) {
          violations.push({
            fieldKey: field.fieldKey,
            code: 'VALIDATOR_FAILED',
            message: `Giá trị của '${field.fieldLabel}' không nằm trong các lựa chọn cho phép.`,
          });
          continue;
        }
      }
      const validators = field.config?.validators;
      if (Array.isArray(validators)) {
        for (const validator of validators) {
          if (!validator || typeof validator !== 'object') continue;
          const definition = validator as { type?: unknown; config?: Record<string, unknown> };
          if (definition.type === 'pattern' && typeof definition.config?.pattern === 'string') {
            let matches = false;
            try {
              matches = new RegExp(definition.config.pattern).test(String(coerced));
            } catch {
              matches = false;
            }
            if (!matches) {
              violations.push({
                fieldKey: field.fieldKey,
                code: 'VALIDATOR_FAILED',
                message: `Giá trị của '${field.fieldLabel}' không đúng định dạng.`,
              });
              break;
            }
          }
          if (definition.type === 'options' && Array.isArray(definition.config?.options)) {
            const allowed = definition.config.options;
            const selected = Array.isArray(coerced) ? coerced : [coerced];
            if (selected.some((value) => !allowed.includes(value))) {
              violations.push({
                fieldKey: field.fieldKey,
                code: 'VALIDATOR_FAILED',
                message: `Giá trị của '${field.fieldLabel}' không nằm trong các lựa chọn cho phép.`,
              });
              break;
            }
          }
        }
      }
    }

    for (const fieldKey of Object.keys(values)) {
      if (!schemaByKey.has(fieldKey)) {
        // Unknown keys are ignored for forward-compat with preset fields.
        continue;
      }
    }

    return violations;
  }

  private applyValue(
    row: FileMetadataValueEntity,
    fieldType: MetadataFieldType,
    rawValue: unknown,
  ): void {
    row.valueText = null;
    row.valueNumber = null;
    row.valueDate = null;
    row.valueUserId = null;
    row.valueJson = null;

    if (this.isEmptyValue(rawValue)) return;

    switch (fieldType) {
      case 'text':
        row.valueText = String(rawValue);
        break;
      case 'number':
        row.valueNumber = String(rawValue);
        break;
      case 'date':
        row.valueDate = new Date(String(rawValue));
        break;
      case 'user':
      case 'file_ref':
        row.valueUserId = null;
        row.valueText = String(rawValue);
        break;
      case 'checkbox':
        row.valueJson = { checked: Boolean(rawValue) };
        break;
      case 'select':
        row.valueText = String(rawValue);
        break;
      case 'multi_select':
        row.valueJson = { values: Array.isArray(rawValue) ? rawValue.map(String) : [String(rawValue)] };
        break;
      default:
        row.valueText = String(rawValue);
    }
  }

  private coerceValue(fieldType: MetadataFieldType, rawValue: unknown): unknown | undefined {
    switch (fieldType) {
      case 'text':
      case 'select':
        return typeof rawValue === 'string' || typeof rawValue === 'number'
          ? String(rawValue)
          : undefined;
      case 'number': {
        const n = typeof rawValue === 'number' ? rawValue : Number(rawValue);
        return Number.isFinite(n) ? n : undefined;
      }
      case 'date': {
        const d = rawValue instanceof Date ? rawValue : new Date(String(rawValue));
        return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
      }
      case 'user':
      case 'file_ref':
        return typeof rawValue === 'string' && rawValue.length > 0 ? rawValue : undefined;
      case 'checkbox':
        return Boolean(rawValue);
      case 'multi_select':
        return Array.isArray(rawValue) ? rawValue.map(String) : [String(rawValue)];
      default:
        return rawValue;
    }
  }

  private isEmptyValue(value: unknown): boolean {
    if (value === undefined || value === null) return true;
    if (typeof value === 'string') return value.trim() === '';
    if (Array.isArray(value)) return value.length === 0;
    return false;
  }

  private readValue(row: FileMetadataValueEntity): unknown {
    if (row.valueText !== null) return row.valueText;
    if (row.valueNumber !== null) return Number(row.valueNumber);
    if (row.valueDate !== null) return row.valueDate;
    if (row.valueUserId !== null) return row.valueUserId;
    if (row.valueJson !== null) {
      const json = row.valueJson as { checked?: boolean; values?: string[] };
      if (Array.isArray(json.values)) return json.values;
      if (typeof json.checked === 'boolean') return json.checked;
      return row.valueJson;
    }
    return null;
  }

  private buildResponse(
    fileId: string,
    schema: MetadataSchemaEntity[],
    rows: FileMetadataValueEntity[],
  ): FileMetadataResponseDto {
    const byFieldId = new Map(rows.map((row) => [row.schemaFieldId, row]));
    const values: MetadataFieldValueDto[] = schema.map((field) => ({
      fieldKey: field.fieldKey,
      value: this.readValue(byFieldId.get(field.id) ?? emptyRow(fileId, field.id)),
    }));

    const requiredFields = schema.filter((field) => field.required);
    const requiredFilled = requiredFields.filter((field) => {
      const row = byFieldId.get(field.id);
      return row ? !this.isEmptyValue(this.readValue(row)) : false;
    }).length;

    return {
      fileId,
      values,
      completeness: {
        requiredTotal: requiredFields.length,
        requiredFilled,
      },
    };
  }

  private async activeSchema(workspaceId: string): Promise<MetadataSchemaEntity[]> {
    return this.schemaRepository.find({
      where: { workspaceId, deletedAt: IsNull() },
      order: { displayOrder: 'ASC', fieldKey: 'ASC' },
    });
  }

  private async requireFile(fileId: string): Promise<FileEntity> {
    const file = await this.fileRepository.findOne({ where: { id: fileId } });
    if (!file) {
      throw new NotFoundException({
        message: 'File not found.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Verify the file id and retry.',
      });
    }
    return file;
  }

  private violationsException(violations: MetadataViolationDto[]): UnprocessableEntityException {
    return new UnprocessableEntityException({
      statusCode: 422,
      message: 'Metadata validation failed.',
      errorCode: 'METADATA_VALIDATION_FAILED',
      suggestedAction: 'Fix the reported field violations and retry.',
      violations,
    });
  }
}

function emptyRow(fileId: string, schemaFieldId: string): FileMetadataValueEntity {
  return {
    id: '',
    fileId,
    schemaFieldId,
    valueText: null,
    valueNumber: null,
    valueDate: null,
    valueUserId: null,
    valueJson: null,
    updatedBy: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  } as FileMetadataValueEntity;
}
