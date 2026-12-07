import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { PaginationQueryDto } from '@common/dto/pagination-query.dto';
import {
  CreateCommentDto,
  CommentRegisterQueryDto,
} from './dto-transmittals';
import { CommentService } from './comment.service';

@Controller('comments')
export class CommentController {
  constructor(private readonly commentService: CommentService) {}

  @Get('/transmittals/:id/comments')
  @RequireCapability('review')
  @RequirePermissions(Permission.VIEW)
  getByTransmittal(
    @Param('id') id: string,
    @Query() query: PaginationQueryDto,
  ): Promise<unknown> {
    return this.commentService.getByTransmittal(id, query);
  }

  @Get(':id/replies')
  @RequireCapability('review')
  @RequirePermissions(Permission.VIEW)
  getReplies(@Param('id') id: string): Promise<unknown> {
    return this.commentService.getReplies(id);
  }

  @Post('/transmittals/:id/comments')
  @RequireCapability('review')
  @RequirePermissions(Permission.COMMENT)
  create(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: CreateCommentDto,
  ): Promise<unknown> {
    return this.commentService.create(id, user, body);
  }

  @Post(':id/reply')
  @RequireCapability('review')
  @RequirePermissions(Permission.COMMENT)
  reply(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: CreateCommentDto,
  ): Promise<unknown> {
    return this.commentService.reply(id, user, body);
  }

  @Post(':id/resolve')
  @RequireCapability('review')
  @RequirePermissions(Permission.EDIT)
  resolve(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.commentService.resolve(id, user);
  }

  @Post(':id/reopen')
  @RequireCapability('review')
  @RequirePermissions(Permission.EDIT)
  reopen(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.commentService.reopen(id, user);
  }

  @Get('register')
  @RequirePermissions(Permission.VIEW)
  getCommentRegister(@Query() query: CommentRegisterQueryDto): Promise<unknown> {
    return this.commentService.getCommentRegister(query);
  }
}
