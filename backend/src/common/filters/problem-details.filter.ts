import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ProblemDetails } from '@common/dto/problem-details.dto';

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const internalErrorMessage = 'An unexpected error occurred. Please contact support if it persists.';

    let detail = internalErrorMessage;
    let errorCode = 'INTERNAL_ERROR';
    let suggestedAction = 'Retry the request. If the issue continues, contact support with the error code.';

    if (exception instanceof HttpException) {
      const payload = exception.getResponse() as Record<string, unknown> | string;
      if (typeof payload === 'string') {
        detail = payload;
      } else {
        detail = typeof payload.message === 'string' ? payload.message : detail;
        if (Array.isArray(payload.message) && payload.message.length > 0) {
          detail = payload.message.join('; ');
        }
        errorCode = typeof payload.errorCode === 'string' ? payload.errorCode : errorCode;
        suggestedAction =
          typeof payload.suggestedAction === 'string' ? payload.suggestedAction : suggestedAction;
      }
    }

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.originalUrl} failed with ${status}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    const problem: ProblemDetails & { statusCode?: number; violations?: unknown } = {
      type: `https://httpstatuses.com/${status}`,
      title: HttpStatus[status] ?? 'Error',
      status,
      detail,
      instance: request.originalUrl,
      errorCode,
      suggestedAction,
    };


    if (exception instanceof HttpException) {
      const payload = exception.getResponse() as Record<string, unknown> | string;
      if (typeof payload === 'object' && payload !== null) {
        if (typeof payload.statusCode === 'number') {
          problem.statusCode = payload.statusCode;
        }
        if (Array.isArray(payload.violations)) {
          problem.violations = payload.violations;
        }
      }
    }
    response
      .status(status)
      .setHeader('content-type', 'application/problem+json')
      .setHeader('x-request-id', request.headers['x-request-id'] ?? randomUUID())
      .json(problem);
  }
}
