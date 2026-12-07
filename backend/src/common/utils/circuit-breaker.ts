import { Logger } from '@nestjs/common';

export type CircuitState = 'closed' | 'open' | 'half_open';

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  successThreshold?: number;
  timeoutMs?: number;
  resetTimeoutMs?: number;
  name?: string;
}

export interface BreakerResult<T> {
  success: boolean;
  data?: T;
  error?: Error;
  state: CircuitState;
  latencyMs: number;
}

export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime = 0;
  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly timeoutMs: number;
  private readonly resetTimeoutMs: number;
  private readonly logger: Logger;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.successThreshold = options.successThreshold ?? 2;
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30000;
    this.logger = new Logger(`CircuitBreaker:${options.name ?? 'unnamed'}`);
  }

  getState(): CircuitState {
    return this.state;
  }

  private async tryReset(): Promise<void> {
    if (this.state === 'open' && Date.now() - this.lastFailureTime >= this.resetTimeoutMs) {
      this.state = 'half_open';
      this.successCount = 0;
      this.logger.warn('Circuit half-open, allowing probe request');
    }
  }

  async call<T>(fn: () => Promise<T>): Promise<BreakerResult<T>> {
    await this.tryReset();

    if (this.state === 'open') {
      return { success: false, error: new Error('Circuit breaker is OPEN'), state: this.state, latencyMs: 0 };
    }

    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      const result = await (async () => {
        try {
          return await fn();
        } finally {
          clearTimeout(timer);
        }
      })();
      const latencyMs = Date.now() - start;

      this.onSuccess();
      return { success: true, data: result, state: this.state, latencyMs };
    } catch (error) {
      const latencyMs = Date.now() - start;
      this.onFailure(error instanceof Error ? error : new Error(String(error)));
      return { success: false, error: error instanceof Error ? error : new Error(String(error)), state: this.state, latencyMs };
    }
  }

  private onSuccess(): void {
    if (this.state === 'half_open') {
      this.successCount++;
      if (this.successCount >= this.successThreshold) {
        this.state = 'closed';
        this.failureCount = 0;
        this.logger.log('Circuit closed after successful probe');
      }
    } else {
      this.failureCount = 0;
    }
  }

  private onFailure(error: Error): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    this.logger.warn(`Failure #${this.failureCount}/${this.failureThreshold}: ${error.message}`);

    if (this.state === 'half_open' || this.failureCount >= this.failureThreshold) {
      this.state = 'open';
      this.logger.error('Circuit OPEN due to failure threshold reached');
    }
  }
}
