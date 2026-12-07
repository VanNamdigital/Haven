import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import { Public } from '@common/decorators/public.decorator';
import { HealthService } from './health.service';
import { Response } from 'express';

@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get('health/live')
  live(): Record<string, unknown> {
    return this.healthService.live();
  }

  @Public()
  @Get('health/ready')
  async ready(@Res({ passthrough: true }) response: Response): Promise<unknown> {
    const result = await this.healthService.ready();
    if (result.status !== 'ready') {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return result;
  }

  @Public()
  @Get('health')
  async health(): Promise<unknown> {
    return this.healthService.check();
  }

  @Get('metrics')
  @Header('content-type', 'text/plain; version=0.0.4')
  async metrics(): Promise<string> {
    return this.healthService.metrics();
  }
}
