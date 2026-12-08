import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  ValidateIf,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { ProjectDirectoryService } from './project-directory.service';
import { INFORMATION_ROLES, type InformationRole } from '../presets/preset-contract-validation';

class OrganizationDto {
  @ValidateIf((_object, value) => value !== undefined) @IsIn(INFORMATION_ROLES) informationRole?: InformationRole;
  @IsString() @Length(1, 64) @Matches(/^[A-Za-z0-9_.-]+$/) code!: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 255)
  name!: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 128)
  projectRole!: string;
}
class TeamDto {
  @IsUUID() organizationId!: string;
  @IsString() @Length(1, 64) @Matches(/^[A-Za-z0-9_.-]+$/) code!: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 255)
  name!: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 128)
  discipline!: string;
}
class OrganizationPatchDto {
  @ValidateIf((_object, value) => value !== undefined) @IsIn(INFORMATION_ROLES) informationRole?: InformationRole;
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 255)
  name?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 128)
  projectRole?: string;
  @ValidateIf((_object, value) => value !== undefined) @IsBoolean() isActive?: boolean;
}
class TeamPatchDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 255)
  name?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 128)
  discipline?: string;
  @ValidateIf((_object, value) => value !== undefined) @IsBoolean() isActive?: boolean;
}
class MembersDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  userIds!: string[];
}
@Controller('workspaces/:workspaceId/information-management/directory')
@RequireCapability('workflow')
export class ProjectDirectoryController {
  constructor(private readonly service: ProjectDirectoryService) {}
  @Get()
  @RequirePermissions(Permission.VIEW)
  overview(@Param('workspaceId') workspaceId: string, @CurrentUser() actor: { id: string }) {
    return this.service.overview(workspaceId, actor.id);
  }
  @Post('organizations')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  organization(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() actor: { id: string },
    @Body() body: OrganizationDto,
  ) {
    return this.service.createOrganization(workspaceId, actor.id, body);
  }
  @Patch('organizations/:id')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  updateOrganization(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Body() body: OrganizationPatchDto,
  ) {
    return this.service.updateOrganization(workspaceId, actor.id, id, body);
  }
  @Post('teams')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  team(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() actor: { id: string },
    @Body() body: TeamDto,
  ) {
    return this.service.createTeam(workspaceId, actor.id, body);
  }
  @Patch('teams/:id')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  updateTeam(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Body() body: TeamPatchDto,
  ) {
    return this.service.updateTeam(workspaceId, actor.id, id, body);
  }
  @Put('teams/:id/members')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  members(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Body() body: MembersDto,
  ) {
    return this.service.setMembers(workspaceId, actor.id, id, body.userIds);
  }
}
