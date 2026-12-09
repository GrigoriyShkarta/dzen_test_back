import { Module } from '@nestjs/common';
import { SessionsGateway } from './sessions.gateway';
import { SessionsService } from './sessions.service';
import { InMemorySessionsStore, SESSIONS_STORE } from './sessions.store';

@Module({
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
