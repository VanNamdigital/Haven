import { Controller, Get, Query } from '@nestjs/common';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { SearchQueryDto } from './dto-search';
import { SearchService } from './search.service';
import { CurrentUser } from '@common/decorators/current-user.decorator';

@Controller('search/legacy')
@RequireCapability('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @RequirePermissions(Permission.VIEW)
  async search(@Query() query: SearchQueryDto, @CurrentUser() actor: { id: string }): Promise<unknown> {
    return this.searchService.search(query, actor.id);
  }

  @Get('suggest')
  @RequirePermissions(Permission.VIEW)
  async suggest(
    @CurrentUser() actor: { id: string },
    @Query('workspaceId') workspaceId: string,
    @Query('q') q: string,
  ): Promise<unknown> {
    return this.searchService.suggest(workspaceId, q, actor.id);
  }

  @Get('items')
  @RequirePermissions(Permission.VIEW)
  async searchItems(@Query() query: SearchQueryDto, @CurrentUser() actor: { id: string }): Promise<unknown> {
    return this.searchService.search(query, actor.id);
  }
}
