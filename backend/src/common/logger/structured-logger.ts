import { LoggerService, LogLevel } from '@nestjs/common';

export class StructuredLogger implements LoggerService {
  constructor(private readonly defaultContext?: string) {}

  private ctx(context?: string): string | undefined {
    return context ?? this.defaultContext;
  }
  private formatMessage(level: string, message: unknown, context?: string, meta?: Record<string, unknown>): string {
    const serializedMessage =
      message instanceof Error
        ? { errorMessage: message.message, stack: message.stack, name: message.name }
        : message;
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      message: serializedMessage,
      context: this.ctx(context),
      ...meta,
    };
    return JSON.stringify(entry);
  }

  log(message: unknown, context?: string, meta?: Record<string, unknown>): void {
    process.stdout.write(this.formatMessage('info', message, context, meta) + '\n');
  }

  error(message: unknown, trace?: string, context?: string, meta?: Record<string, unknown>): void {
    const serializedMessage =
      message instanceof Error
        ? { errorMessage: message.message, stack: message.stack, name: message.name }
        : message;
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level: 'error',
      message: serializedMessage,
      context: this.ctx(context),
      ...meta,
    };
    if (trace) entry.trace = trace;
    else if (message instanceof Error && message.stack) entry.trace = message.stack;
    process.stderr.write(JSON.stringify(entry) + '\n');
  }

  warn(message: unknown, context?: string, meta?: Record<string, unknown>): void {
    process.stdout.write(this.formatMessage('warn', message, context, meta) + '\n');
  }

  debug(message: unknown, context?: string, meta?: Record<string, unknown>): void {
    process.stdout.write(this.formatMessage('debug', message, context, meta) + '\n');
  }

  verbose(message: unknown, context?: string, meta?: Record<string, unknown>): void {
    process.stdout.write(this.formatMessage('verbose', message, context, meta) + '\n');
  }

  setLogLevels?(levels: LogLevel[]): void {
    void levels;
  }
}
