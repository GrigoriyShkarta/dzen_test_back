import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtVerifierModule } from '../auth/jwt-verifier.module';
import { SessionsGateway } from './sessions.gateway';
import { SessionsService } from './sessions.service';
import {
  InMemorySessionsStore,
  RedisSessionsStore,
  SESSIONS_STORE,
  type SessionsStore,
} from './sessions.store';

@Module({
  imports: [JwtVerifierModule],
  providers: [
    {
      provide: SESSIONS_STORE,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): SessionsStore => {
        const redisUrl = configService.get<string>('REDIS_URL')?.trim();
        if (redisUrl) {
          return new RedisSessionsStore(redisUrl);
        }
        return new InMemorySessionsStore();
      },
    },
    SessionsService,
    SessionsGateway,
  ],
  exports: [SessionsService],
})
export class SessionsModule {}
