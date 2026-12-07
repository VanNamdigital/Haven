import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import {
  DelegateReviewDto,
  ListReviewTasksDto,
  SubmitReviewDto,
} from './dto-transmittals';
import { ReviewService } from './review.service';

@Controller('reviews')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get('my-tasks')
  @RequirePermissions(Permission.VIEW)
  getMyReviewTasks(
    @CurrentUser() user: { id: string },
    @Query() query: ListReviewTasksDto,
  ): Promise<unknown> {
    return this.reviewService.getMyReviewTasks(user, query);
  }

  @Get(':id')
  @RequireCapability('review')
  @RequirePermissions(Permission.VIEW)
  getReviewDetail(@Param('id') id: string): Promise<unknown> {
    return this.reviewService.getReviewDetail(id);
  }

  @Post(':id/start')
  @RequireCapability('review')
  @RequirePermissions(Permission.EDIT)
  startReview(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.reviewService.startReview(id, user);
  }

  @Post(':id/submit')
  @RequireCapability('review')
  @RequirePermissions(Permission.EDIT)
  submitReview(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: SubmitReviewDto,
  ): Promise<unknown> {
    return this.reviewService.submitReview(id, user, body);
  }

  @Post(':id/skip')
  @RequireCapability('review')
  @RequirePermissions(Permission.EDIT)
  skipReview(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.reviewService.skipReview(id, user);
  }

  @Post(':id/delegate')
  @RequireCapability('review')
  @RequirePermissions(Permission.EDIT)
  delegateReview(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: DelegateReviewDto,
  ): Promise<unknown> {
    return this.reviewService.delegateReview(id, user, body);
  }
}
