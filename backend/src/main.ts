import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from '@common/filters/problem-details.filter';
import { CorrelationIdInterceptor } from '@common/interceptors/correlation-id.interceptor';
import { RequestLoggingMiddleware } from './middlewares/request-logging.middleware';
import { StructuredLogger } from '@common/logger/structured-logger';
import { MetricsService } from '@modules/health/metrics.service';

async function bootstrap(): Promise<void> {
  const logger = new StructuredLogger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    cors: false,
    rawBody: true,
    logger: logger,
  });
  const corsOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (corsOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one explicit origin.');
  }
  const apiPublicUrl = process.env.API_PUBLIC_URL ?? 'http://localhost:3000';
  const collaboraPublicUrl = process.env.COLLABORA_PUBLIC_URL ?? 'http://localhost:9980';

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", apiPublicUrl, ...corsOrigins],
          frameSrc: ["'self'", apiPublicUrl, collaboraPublicUrl, ...corsOrigins],
          frameAncestors: ["'self'", apiPublicUrl, ...corsOrigins],
        },
      },
      frameguard: false,
      referrerPolicy: { policy: 'no-referrer' },
      hsts: {
        maxAge: 31_536_000,
        includeSubDomains: true,
        preload: true,
      },
    }),
  );

  app.use(compression());
  const requestLogger = new RequestLoggingMiddleware(app.get(MetricsService));
  app.use(requestLogger.use.bind(requestLogger));

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    exposedHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'x-request-id',
      'Accept-Ranges',
      'Content-Range',
      'Content-Length',
      'Content-Type',
      'Content-Disposition',
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.useGlobalFilters(new ProblemDetailsFilter());
  app.useGlobalInterceptors(new CorrelationIdInterceptor());

  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('DMS Cloud Workspace API')
      .setDescription('Production API for DMS Cloud Workspace')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document);
  }

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  logger.log(`API running on port ${port}`);

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Rejection', undefined, undefined, { reason: String(reason) });
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception', undefined, undefined, { stack: error instanceof Error ? error.stack : undefined });
  });

  const signals = ['SIGTERM', 'SIGINT'] as const;
  for (const signal of signals) {
    process.on(signal, async () => {
      logger.log(`Received ${signal}. Starting graceful shutdown...`);
      try {
        await app.close();
        logger.log('HTTP server closed.');
      } catch (err) {
        logger.error(`Error during ${signal} shutdown:`, undefined, undefined, { error: String(err) });
      }
      process.exit(0);
    });
  }
}

bootstrap();

