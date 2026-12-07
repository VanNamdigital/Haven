import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { MetricsService } from '@modules/health/metrics.service';

@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly metrics?: MetricsService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const startedAt = process.hrtime.bigint();
    if (this.metrics) (request as Request & { metricsObserved?: boolean }).metricsObserved = true;
    response.on('finish', () => {
      const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      this.metrics?.recordRequest(elapsedMs / 1000, response.statusCode, typeof request.route?.path === 'string' ? request.route.path : undefined, request.method);
      const requestId = request.headers['x-request-id'] ?? '-';
      this.logger.log(
        JSON.stringify({
          event: 'http_request',
          requestId,
          method: request.method,
          path: request.originalUrl.split('?')[0].replace(/(\/public\/)[^/]+/g, '$1[redacted]'),
          statusCode: response.statusCode,
          elapsedMs: Number(elapsedMs.toFixed(2)),
        }),
      );
    });

    next();
  }
}
