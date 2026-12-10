import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import { REFRESH_TOKEN_COOKIE } from './auth/auth.constants';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { securityHeadersMiddleware } from './common/middleware/security-headers.middleware';
import { NodeEnvironment, parseCorsOrigins } from './config/env.validation';
import { RedisIoAdapter } from './sessions/redis-io.adapter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  const configService = app.get(ConfigService);

  const corsOrigins = parseCorsOrigins(
    configService.get<string>('CORS_ORIGINS'),
  );
  const port = configService.get<number>('PORT') ?? 4000;
  const nodeEnv =
    configService.get<NodeEnvironment>('NODE_ENV') ??
    NodeEnvironment.Development;

  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(cookieParser());
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: true, limit: '100kb' }));

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    exposedHeaders: ['X-Total-Count'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  const redisUrl = configService.get<string>('REDIS_URL')?.trim();
  if (redisUrl) {
    const redisIoAdapter = new RedisIoAdapter(app, redisUrl);
    await redisIoAdapter.connectToRedis();
    app.useWebSocketAdapter(redisIoAdapter);
  }

  const enableSwagger =
    nodeEnv !== NodeEnvironment.Production ||
    configService.get<string>('ENABLE_SWAGGER') === 'true';

  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Orders & Products API')
      .setDescription(
        'REST & Socket.IO API for the Orders & Products inventory SPA',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth(REFRESH_TOKEN_COOKIE)
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(port);
}

void bootstrap();
