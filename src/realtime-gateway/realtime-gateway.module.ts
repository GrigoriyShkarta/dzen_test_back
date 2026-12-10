import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { RedisEventBridgeService } from '../common/events/redis-event-bridge.service';
import { validateEnv } from '../config/env.validation';
import { SessionsModule } from '../sessions/sessions.module';
import { RealtimeHealthController } from './realtime-health.controller';

/**
 * Standalone, database-free Realtime & Presence Gateway microservice module.
 * Requires only Redis and JWT_ACCESS_SECRET (no PrismaModule / MySQL dependency).
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    EventEmitterModule.forRoot(),
    SessionsModule,
  ],
  controllers: [RealtimeHealthController],
  providers: [RedisEventBridgeService],
})
export class RealtimeGatewayModule {}
