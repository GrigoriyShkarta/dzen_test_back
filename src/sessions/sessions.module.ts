import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SessionsGateway } from './sessions.gateway';
import { SessionsService } from './sessions.service';
import { InMemorySessionsStore, SESSIONS_STORE } from './sessions.store';

@Module({
  imports: [AuthModule],
  providers: [
    {
      provide: SESSIONS_STORE,
      useClass: InMemorySessionsStore,
    },
    SessionsService,
    SessionsGateway,
  ],
  exports: [SessionsService],
})
export class SessionsModule {}
