import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { MetricsService } from '@modules/health/metrics.service';

type HttpResponse = {
  statusCode?: number;
  once?: (event: 'finish', listener: () => void) => void;
};

@Injectable()
export class RequestMetricsInterceptor implements NestInterceptor {
  constructor(private readonly metricsService: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ method?: string; route?: { path?: string }; metricsObserved?: boolean }>();
    if (request.metricsObserved) return next.handle();
    const started = process.hrtime.bigint();
    const response = context.switchToHttp().getResponse<HttpResponse>();
    const route = request.route?.path;
    let recorded = false;
    response.once?.('finish', () => {
      recorded = true;
      this.record(started, response.statusCode ?? 200, route, request.method);
    });
    return next.handle().pipe(
      tap({
        next: () => {
          if (!recorded && !response.once) {
            this.record(started, response.statusCode ?? 200, route, request.method);
          }
        },
        error: () => {
          if (!recorded && !response.once) {
            this.record(started, response.statusCode ?? 500, route, request.method);
          }
        },
      }),
    );
  }

  private record(started: bigint, statusCode: number, route?: string, method?: string): void {
    const durationSeconds = Number(process.hrtime.bigint() - started) / 1_000_000_000;
    this.metricsService.recordRequest(durationSeconds, statusCode, route, method);
  }
}
