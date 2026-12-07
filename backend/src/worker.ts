import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';
import { StructuredLogger } from '@common/logger/structured-logger';

async function bootstrap(): Promise<void> {
  const logger = new StructuredLogger('Worker');

  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger,
  });

  logger.log('Worker process started and awaiting jobs.');

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Rejection', undefined, undefined, { reason: String(reason) });
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception', undefined, undefined, { stack: error instanceof Error ? error.stack : undefined });
  });

  process.on('SIGTERM', async () => {
    logger.warn('SIGTERM received. Closing worker context...');
    try {
      await app.close();
      logger.log('Worker context closed.');
    } catch (err) {
      logger.error('Error during SIGTERM shutdown:', undefined, undefined, { error: String(err) });
    }
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    logger.warn('SIGINT received. Closing worker context...');
    try {
      await app.close();
      logger.log('Worker context closed.');
    } catch (err) {
      logger.error('Error during SIGINT shutdown:', undefined, undefined, { error: String(err) });
    }
    process.exit(0);
  });
}

bootstrap().catch((error) => {
  new StructuredLogger('Worker').error('Worker bootstrap failed', undefined, undefined, { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
