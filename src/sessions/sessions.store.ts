import { Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

export const SESSIONS_STORE = Symbol('SESSIONS_STORE');

export interface SessionsStore {
  add(socketId: string): Promise<number> | number;
  remove(socketId: string): Promise<number> | number;
  count(): Promise<number> | number;
  clear(): Promise<void> | void;
}

export class InMemorySessionsStore implements SessionsStore {
  private readonly activeSocketIds = new Set<string>();

  add(socketId: string): number {
    if (socketId) {
      this.activeSocketIds.add(socketId);
    }
    return this.activeSocketIds.size;
  }

  remove(socketId: string): number {
    if (socketId) {
      this.activeSocketIds.delete(socketId);
    }
    return this.activeSocketIds.size;
  }

  count(): number {
    return this.activeSocketIds.size;
  }

  clear(): void {
    this.activeSocketIds.clear();
  }
}

const DEFAULT_REDIS_SESSIONS_KEY = 'inventory:active_sessions';

/**
 * Redis-backed SessionsStore enabling accurate active-tab counts across
 * horizontally scaled backend pods. Tracks local socket IDs so graceful
 * shutdown cleans up only this pod's connections from the shared Redis set.
 */
export class RedisSessionsStore implements SessionsStore, OnModuleDestroy {
  private readonly logger = new Logger(RedisSessionsStore.name);
  private readonly localSocketIds = new Set<string>();
  private readonly client: Redis;
  private readonly key: string;

  constructor(
    redisUrlOrClient: string | Redis,
    key = DEFAULT_REDIS_SESSIONS_KEY,
  ) {
    this.key = key;
    this.client =
      typeof redisUrlOrClient === 'string'
        ? new Redis(redisUrlOrClient, { maxRetriesPerRequest: 3 })
        : redisUrlOrClient;

    if (typeof redisUrlOrClient === 'string') {
      this.client.on('error', (err) => {
        this.logger.error(`RedisSessionsStore error: ${err.message}`);
      });
    }
  }

  async add(socketId: string): Promise<number> {
    if (socketId) {
      this.localSocketIds.add(socketId);
      await this.client.sadd(this.key, socketId);
    }
    return this.client.scard(this.key);
  }

  async remove(socketId: string): Promise<number> {
    if (socketId) {
      this.localSocketIds.delete(socketId);
      await this.client.srem(this.key, socketId);
    }
    return this.client.scard(this.key);
  }

  async count(): Promise<number> {
    return this.client.scard(this.key);
  }

  async clear(): Promise<void> {
    const ids = Array.from(this.localSocketIds);
    this.localSocketIds.clear();
    if (ids.length > 0) {
      await this.client.srem(this.key, ...ids);
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.clear();
      await this.client.quit();
    } catch {
      // Ignore shutdown errors if Redis is already closed
    }
  }
}
