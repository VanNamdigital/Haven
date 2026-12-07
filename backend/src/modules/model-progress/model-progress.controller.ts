import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import {
  CreateModelObjectSetDto,
  CreateModelProgressEventDto,
  GenerateModelProgressSnapshotDto,
  ModelProgressQueryDto,
} from './dto-model-progress';
import { ModelProgressService } from './model-progress.service';

@Controller('model-progress')
export class ModelProgressController {
  constructor(private readonly modelProgressService: ModelProgressService) {}

  @Get('object-sets')
  listObjectSets(
    @CurrentUser() user: { id: string },
    @Query() query: ModelProgressQueryDto,
  ): Promise<unknown> {
    return this.modelProgressService.listObjectSets(user, query);
  }

  @Post('object-sets')
  createObjectSet(
    @CurrentUser() user: { id: string },
    @Body() body: CreateModelObjectSetDto,
  ): Promise<unknown> {
    return this.modelProgressService.createObjectSet(user, body);
  }

  @Get('events')
  listEvents(
    @CurrentUser() user: { id: string },
    @Query() query: ModelProgressQueryDto,
  ): Promise<unknown> {
    return this.modelProgressService.listEvents(user, query);
  }

  @Post('events')
  createEvent(
    @CurrentUser() user: { id: string },
    @Body() body: CreateModelProgressEventDto,
  ): Promise<unknown> {
    return this.modelProgressService.createEvent(user, body);
  }

  @Get('snapshots')
  listSnapshots(
    @CurrentUser() user: { id: string },
    @Query() query: ModelProgressQueryDto,
  ): Promise<unknown> {
    return this.modelProgressService.listSnapshots(user, query);
  }

  @Post('snapshots/generate')
  generateSnapshot(
    @CurrentUser() user: { id: string },
    @Body() body: GenerateModelProgressSnapshotDto,
  ): Promise<unknown> {
    return this.modelProgressService.generateSnapshot(user, body);
  }

  @Get('timeline')
  timeline(
    @CurrentUser() user: { id: string },
    @Query() query: ModelProgressQueryDto,
  ): Promise<unknown> {
    return this.modelProgressService.timeline(user, query);
  }
}
