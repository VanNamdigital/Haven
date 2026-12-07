import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import {
  AddDocumentDto,
  AddRecipientDto,
  CancelTransmittalDto,
  CreateTransmittalDto,
  ListTransmittalsDto,
  RecallTransmittalDto,
  UpdateTransmittalDto,
} from './dto-transmittals';
import { TransmittalsService } from './transmittals.service';

@Controller('transmittals')
@RequireCapability('transmittal')
export class TransmittalsController {
  constructor(private readonly transmittalsService: TransmittalsService) {}

  @Post()
  @RequirePermissions(Permission.EDIT)
  create(
    @CurrentUser() user: { id: string },
    @Body() body: CreateTransmittalDto,
  ): Promise<unknown> {
    return this.transmittalsService.create(user, body);
  }

  @Patch(':id')
  @RequirePermissions(Permission.EDIT)
  update(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: UpdateTransmittalDto,
  ): Promise<unknown> {
    return this.transmittalsService.update(id, user, body);
  }

  @Get()
  @RequirePermissions(Permission.VIEW)
  list(@Query() query: ListTransmittalsDto): Promise<unknown> {
    return this.transmittalsService.list(query);
  }

  @Get('stats')
  @RequirePermissions(Permission.VIEW)
  stats(@Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.transmittalsService.getTransmittalStats(workspaceId);
  }

  @Get(':id')
  @RequirePermissions(Permission.VIEW)
  getById(@Param('id') id: string): Promise<unknown> {
    return this.transmittalsService.getById(id);
  }

  @Post(':id/documents')
  @RequirePermissions(Permission.EDIT)
  addDocument(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: AddDocumentDto,
  ): Promise<unknown> {
    return this.transmittalsService.addDocument(id, user, body);
  }

  @Delete(':id/documents/:docId')
  @RequirePermissions(Permission.EDIT)
  removeDocument(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Param('docId') docId: string,
  ): Promise<void> {
    return this.transmittalsService.removeDocument(id, docId, user);
  }

  @Post(':id/recipients')
  @RequirePermissions(Permission.EDIT)
  addRecipient(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: AddRecipientDto,
  ): Promise<unknown> {
    return this.transmittalsService.addRecipient(id, user, body);
  }

  @Delete(':id/recipients/:recipientId')
  @RequirePermissions(Permission.EDIT)
  removeRecipient(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Param('recipientId') recipientId: string,
  ): Promise<void> {
    return this.transmittalsService.removeRecipient(id, recipientId, user);
  }

  @Post(':id/send')
  @RequirePermissions(Permission.EDIT)
  send(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.transmittalsService.send(id, user);
  }

  @Post(':id/recall')
  @RequirePermissions(Permission.EDIT)
  recall(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: RecallTransmittalDto,
  ): Promise<unknown> {
    return this.transmittalsService.recall(id, user, body);
  }

  @Post(':id/cancel')
  @RequirePermissions(Permission.EDIT)
  cancel(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: CancelTransmittalDto,
  ): Promise<unknown> {
    return this.transmittalsService.cancel(id, user, body);
  }

  @Post(':id/acknowledge')
  @RequirePermissions(Permission.VIEW)
  acknowledge(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body('recipientId') recipientId: string,
  ): Promise<unknown> {
    return this.transmittalsService.acknowledge(id, recipientId, user);
  }

  @Post(':id/close')
  @RequirePermissions(Permission.EDIT)
  close(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.transmittalsService.close(id, user);
  }
}
