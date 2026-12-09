import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  InMemorySessionsStore,
  SESSIONS_STORE,
  SessionsStore,
} from './sessions.store';

@Injectable()
export class SessionsService {
  private readonly store: SessionsStore;

  constructor(
    @Optional()
    @Inject(SESSIONS_STORE)
    store?: SessionsStore,
  ) {
    this.store = store ?? new InMemorySessionsStore();
  }

  addSession(socketId: string): number {
    return this.store.add(socketId);
  }

  removeSession(socketId: string): number {
    return this.store.remove(socketId);
  }

  getActiveCount(): number {
    return this.store.count();
  }

  clear(): void {
    this.store.clear();
  }
}
