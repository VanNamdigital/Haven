import { Controller, Get, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { RequirePermissions, Permission } from '@common/decorators/permissions.decorator';
import { AuditQueryDto } from './audit-query.dto';
import { AuditService } from './audit.service';

@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(Permission.AUDIT_LOG)
  async list(@Query() query: AuditQueryDto): Promise<unknown> {
    return this.auditService.query(query);
  }

  @Get('export')
  @RequirePermissions(Permission.AUDIT_LOG)
  async export(@Query() query: AuditQueryDto, @Res() res: Response): Promise<void> {
    if (query.format === 'json') {
      const payload = await this.auditService.exportEntries(query);
      res.setHeader('content-type', 'application/json');
      res.send(JSON.stringify(payload));
      return;
    }

    const csv = await this.auditService.export(query);
    res.setHeader('content-type', 'text/csv');
    res.setHeader('content-disposition', 'attachment; filename="audit-logs.csv"');
    res.send(csv);
  }

  @Get('verify-chain')
  @RequirePermissions(Permission.AUDIT_LOG)
  async verifyChain(): Promise<unknown> {
    return this.auditService.verifyChain();
  }
}
