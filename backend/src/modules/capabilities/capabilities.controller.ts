import { Body, Controller, Get, NotFoundException, Param, Patch, Req } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { isCapabilityKey } from '@common/contracts/capability';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { CapabilitiesService } from './capabilities.service';
import { CapabilityRolloutService } from './capability-rollout.service';
import { UpdateWorkspaceCapabilityDto } from './dto-update-workspace-capability';
import { UpdateSolutionProfileDto } from './dto-update-solution-profile';

type RequestContext = {
  ip?: string;
  headers: Record<string, string | undefined>;
};

@Controller()
export class CapabilitiesController {
  constructor(
    private readonly capabilitiesService: CapabilitiesService,
    private readonly rolloutService: CapabilityRolloutService,
  ) {}

  @Get('capabilities')
  catalog(): Promise<unknown> {
    return this.capabilitiesService.getCatalog();
  }

  @Get('solution-profiles')
  profiles(): unknown {
    return this.capabilitiesService.getSolutionProfiles();
  }

  @Get('workspaces/:workspaceId/capabilities')
  @RequirePermissions(Permission.VIEW)
  async effectiveCapabilities(@Param('workspaceId') workspaceId: string): Promise<unknown> {
    return {
      workspaceId,
      rollout: this.rolloutService.forWorkspace(workspaceId),
      capabilities: await this.capabilitiesService.getEffectiveCapabilities(workspaceId),
    };
  }

  @Patch('workspaces/:workspaceId/capabilities/:key')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async updateCapability(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('key') key: string,
    @Body() body: UpdateWorkspaceCapabilityDto,
    @Req() req: RequestContext,
  ): Promise<unknown> {
    this.rolloutService.assertWorkspaceEnabled(workspaceId);
    if (!isCapabilityKey(key)) {
      throw new NotFoundException({
        message: 'Capability is not registered.',
        errorCode: 'CAPABILITY_NOT_FOUND',
        suggestedAction: 'Choose a capability from the catalog.',
      });
    }
    return this.capabilitiesService.updateWorkspaceCapability(user, workspaceId, key, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch('workspaces/:workspaceId/solution-profile')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  updateSolutionProfile(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Body() body: UpdateSolutionProfileDto,
    @Req() req: RequestContext,
  ): Promise<unknown> {
    this.rolloutService.assertWorkspaceEnabled(workspaceId);
    return this.capabilitiesService.updateSolutionProfile(user, workspaceId, body.solutionProfile, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
