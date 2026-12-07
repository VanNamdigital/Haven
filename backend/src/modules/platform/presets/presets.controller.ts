import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { PresetDefinitionService } from './preset-definition.service';
import { PresetBindingService } from './preset-binding.service';
import { PresetEngineResolver } from './preset-engine-resolver.service';
import { PresetIoService } from './preset-io.service';
import {
  BindPresetDto,
  ClonePresetDto,
  CreatePresetDto,
  ImportPresetDto,
  PresetDto,
  UpdatePresetDto,
} from './dto-presets';
import type { PresetStatus } from './preset-types';
import { pluginCatalog } from '../../../generated/plugin-catalog.registry';
import { CapabilityRolloutService } from '@modules/capabilities/capability-rollout.service';

function toDto(entity: {
  id: string;
  key: string;
  name: string;
  description: string;
  semver: string;
  status: PresetStatus;
  isSystem: boolean;
  clonedFromId: string | null;
  schema: unknown;
  createdAt: Date;
  updatedAt: Date;
}): PresetDto {
  return {
    id: entity.id,
    key: entity.key,
    name: entity.name,
    description: entity.description,
    semver: entity.semver,
    status: entity.status,
    isSystem: entity.isSystem,
    clonedFromId: entity.clonedFromId,
    schema: entity.schema as PresetDto['schema'],
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  };
}

@ApiTags('Presets')
@Controller('presets')
export class PresetsController {
  constructor(
    private readonly definitions: PresetDefinitionService,
    private readonly io: PresetIoService,
  ) {}

  @Get('plugins/catalog')
  async getPluginCatalog() {
    return { items: pluginCatalog };
  }

  @Get()
  async list(@Query('status') status?: PresetStatus): Promise<{ items: PresetDto[] }> {
    const rows = await this.definitions.list(status ? { status } : undefined);
    return { items: rows.map(toDto) };
  }

  @Get(':presetId')
  async get(@Param('presetId') presetId: string): Promise<PresetDto> {
    return toDto(await this.definitions.getById(presetId));
  }

  @Post()
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async create(
    @Body() dto: CreatePresetDto,
    @CurrentUser() user?: { id: string },
  ): Promise<PresetDto> {
    return toDto(
      await this.definitions.create({
        key: dto.key,
        name: dto.name,
        description: dto.description,
        semver: dto.semver,
        schema: dto.schema,
        status: 'DRAFT',
        createdBy: user?.id ?? null,
      }),
    );
  }

  @Post(':presetId/clone')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async clone(
    @Param('presetId') presetId: string,
    @Body() dto: ClonePresetDto,
    @CurrentUser() user?: { id: string },
  ): Promise<PresetDto> {
    return toDto(
      await this.definitions.clone(presetId, {
        key: dto.key,
        name: dto.name,
        semver: dto.semver,
        createdBy: user?.id ?? null,
      }),
    );
  }

  @Patch(':presetId')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async update(
    @Param('presetId') presetId: string,
    @Body() dto: UpdatePresetDto,
  ): Promise<PresetDto> {
    return toDto(await this.definitions.update(presetId, dto));
  }

  @Get(':presetId/export')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async export(@Param('presetId') presetId: string) {
    return this.io.exportPreset(presetId);
  }

  @Post('import')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async import(
    @Body() dto: ImportPresetDto,
    @CurrentUser() user?: { id: string },
  ): Promise<{ id: string; key: string; semver: string }> {
    return this.io.importPreset(dto.pack, {
      conflictStrategy: dto.conflictStrategy,
      newKey: dto.newKey,
      createdBy: user?.id ?? null,
    });
  }

  @Delete(':presetId')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async remove(@Param('presetId') presetId: string): Promise<void> {
    await this.definitions.delete(presetId);
  }
}

@ApiTags('Workspace Preset Binding')
@Controller('workspaces/:workspaceId')
export class WorkspacePresetController {
  constructor(
    private readonly binding: PresetBindingService,
    private readonly resolver: PresetEngineResolver,
    private readonly rollout: CapabilityRolloutService,
  ) {}

  @Get('preset')
  @RequirePermissions(Permission.VIEW)
  async getEffectivePreset(@Param('workspaceId') workspaceId: string) {
    return this.resolver.resolve(workspaceId);
  }

  @Post('preset-binding')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async bind(
    @Param('workspaceId') workspaceId: string,
    @Body() dto: BindPresetDto,
    @CurrentUser() user?: { id: string },
  ) {
    if (dto.solutionProfile !== undefined) this.rollout.assertWorkspaceEnabled(workspaceId);
    const saved = await this.binding.bind({
      workspaceId,
      presetId: dto.presetId,
      overrides: dto.overrides,
      boundBy: user?.id ?? null,
      solutionProfile: dto.solutionProfile,
    });
    this.resolver.invalidate(workspaceId);
    return {
      id: saved.id,
      workspaceId: saved.workspaceId,
      presetId: saved.presetId,
      presetSemver: saved.presetSemver,
      schemaSnapshot: saved.schemaSnapshot,
      overrides: saved.overrides,
      source: saved.source,
      isActive: saved.isActive,
    };
  }

  @Delete('preset-binding')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async unbind(@Param('workspaceId') workspaceId: string): Promise<void> {
    await this.binding.unbind(workspaceId);
    this.resolver.invalidate(workspaceId);
  }
}
