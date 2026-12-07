import { Module } from '@nestjs/common';
import { CapabilityResourceWorkspaceRegistry } from './resource-workspace.registry';

@Module({
  providers: [CapabilityResourceWorkspaceRegistry],
  exports: [CapabilityResourceWorkspaceRegistry],
})
export class ResourceWorkspaceModule {}
