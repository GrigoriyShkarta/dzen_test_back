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

  async addSession(socketId: string): Promise<number> {
    return await this.store.add(socketId);
  }

  async removeSession(socketId: string): Promise<number> {
    return await this.store.remove(socketId);
  }

  async getActiveCount(): Promise<number> {
    return await this.store.count();
  }

  async clear(): Promise<void> {
    await this.store.clear();
  }
}
