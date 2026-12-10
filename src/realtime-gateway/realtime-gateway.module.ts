import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AuthModule } from '../auth/auth.module';
import { RedisEventBridgeService } from '../common/events/redis-event-bridge.service';
import { validateEnv } from '../config/env.validation';
import { PrismaModule } from '../database/prisma.module';
import { HealthModule } from '../health/health.module';
import { SessionsModule } from '../sessions/sessions.module';

/**
 * Standalone Realtime & Presence Gateway microservice module.
 * Handles WebSocket connections, active-tab presence via Redis ZSET,
 * and broadcasts inventoryChanged events received from Inventory API over Redis Pub/Sub.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    EventEmitterModule.forRoot(),
    PrismaModule,
    AuthModule,
    SessionsModule,
    HealthModule,
  ],
  providers: [RedisEventBridgeService],
})
export class RealtimeGatewayModule {}
