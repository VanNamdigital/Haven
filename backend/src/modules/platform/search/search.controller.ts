import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, Permission } from '@common/decorators/permissions.decorator';
import { SearchService } from './search.service';
import type { SearchResponse } from './dto-search';
import { CurrentUser } from '@common/decorators/current-user.decorator';

@ApiTags('Universal Search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @RequirePermissions(Permission.VIEW)
  async search(
    @CurrentUser() actor: { id: string },
    @Query('q') q = '',
    @Query('workspaceId') workspaceId?: string,
    @Query('size') size?: string,
    @Query('offset') offset?: string,
    @Query() all?: Record<string, string | string[]>,
  ): Promise<SearchResponse> {
    const facets: Record<string, string | string[]> = {};
    for (const [key, value] of Object.entries(all ?? {})) {
      if (key.startsWith('facets[') && key.endsWith(']')) {
        facets[key.slice(7, -1)] = value;
      }
    }
    return this.searchService.search({
      q,
      workspaceId,
      facets,
      size: size ? Number(size) : undefined,
      offset: offset ? Number(offset) : undefined,
    }, actor.id);
  }
}
