import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { securityHeadersMiddleware } from './common/middleware/security-headers.middleware';
import { parseCorsOrigins } from './config/env.validation';
import { RealtimeGatewayModule } from './realtime-gateway/realtime-gateway.module';
import { RedisIoAdapter } from './sessions/redis-io.adapter';

async function bootstrapRealtimeGateway(): Promise<void> {
  process.env.SERVICE_ROLE = process.env.SERVICE_ROLE ?? 'realtime';

  const app = await NestFactory.create<NestExpressApplication>(
    RealtimeGatewayModule,
  );
  const configService = app.get(ConfigService);

  const corsOrigins = parseCorsOrigins(
    configService.get<string>('CORS_ORIGINS'),
  );
  const port = Number(process.env.REALTIME_PORT ?? process.env.PORT ?? 4001);

  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });
  app.enableShutdownHooks();

  const redisUrl = configService.get<string>('REDIS_URL')?.trim();
  if (redisUrl) {
    const redisIoAdapter = new RedisIoAdapter(app, redisUrl);
    await redisIoAdapter.connectToRedis();
    app.useWebSocketAdapter(redisIoAdapter);
  }

  await app.listen(port);
}

void bootstrapRealtimeGateway();
