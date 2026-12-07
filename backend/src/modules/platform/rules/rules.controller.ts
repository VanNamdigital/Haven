import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsArray, IsObject, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { RequirePermissions, Permission } from '@common/decorators/permissions.decorator';
import { RuleValidatorEngine } from './rule-validator-engine';
import type { RuleContext, RuleResult, ValidationRuleDefLike } from './rule-types';

class RuleValidateContextDto {
  @IsString()
  resourceType!: RuleContext['resourceType'];

  @IsString()
  action!: RuleContext['action'];

  @IsOptional()
  @IsString()
  fileName?: string;

  @IsOptional()
  @IsString()
  extension?: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  sizeBytes?: number;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  actorId?: string;

  @IsOptional()
  @IsString()
  workspaceId?: string;
}

class RuleValidateDto {
  @IsArray()
  rules!: ValidationRuleDefLike[];

  @ValidateNested()
  @Type(() => RuleValidateContextDto)
  context!: RuleValidateContextDto;
}

@ApiTags('Rules')
@Controller('rules')
export class RulesController {
  constructor(private readonly ruleEngine: RuleValidatorEngine) {}

  /** Dry-run endpoint used by Preset Builder ValidationRulesEditor. */
  @Post('validate')
  @RequirePermissions(Permission.VIEW)
  async validate(@Body() dto: RuleValidateDto): Promise<RuleResult> {
    const context: RuleContext = {
      resourceType: dto.context.resourceType,
      action: dto.context.action,
      fileName: dto.context.fileName,
      extension: dto.context.extension,
      mimeType: dto.context.mimeType,
      sizeBytes: dto.context.sizeBytes,
      metadata: dto.context.metadata ?? {},
      actorId: dto.context.actorId ?? 'dry-run',
      workspaceId: dto.context.workspaceId ?? 'dry-run',
    };
    return this.ruleEngine.validate(context, dto.rules ?? []);
  }
}
