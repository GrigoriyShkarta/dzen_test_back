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

const DEFAULT_REDIS_SESSIONS_KEY = 'inventory:active_sessions:zset';
export const DEFAULT_SESSION_TTL_MS = 60_000;

export interface RedisSessionsStoreOptions {
  key?: string;
  ttlMs?: number;
  heartbeatIntervalMs?: number;
  now?: () => number;
}

/**
 * Redis-backed SessionsStore using a Sorted Set (ZSET) with per-socket
 * heartbeat timestamps and automatic stale-entry eviction (TTL).
 *
 * Even if a pod crashes abruptly (SIGKILL/OOM) without running onModuleDestroy,
 * its orphaned socket IDs expire automatically once their score falls behind
 * `now - ttlMs`, keeping the global active-tabs counter accurate across pods.
 */
export class RedisSessionsStore implements SessionsStore, OnModuleDestroy {
  private readonly logger = new Logger(RedisSessionsStore.name);
  private readonly localSocketIds = new Set<string>();
  private readonly client: Redis;
  private readonly ownsClient: boolean;
  private readonly key: string;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(
    redisUrlOrClient: string | Redis,
    keyOrOptions: string | RedisSessionsStoreOptions = {},
  ) {
    const options: RedisSessionsStoreOptions =
      typeof keyOrOptions === 'string' ? { key: keyOrOptions } : keyOrOptions;

    this.key = options.key ?? DEFAULT_REDIS_SESSIONS_KEY;
    this.ttlMs =
      options.ttlMs && options.ttlMs > 0
        ? options.ttlMs
        : DEFAULT_SESSION_TTL_MS;
    this.now = options.now ?? (() => Date.now());
    this.ownsClient = typeof redisUrlOrClient === 'string';

    this.client =
      typeof redisUrlOrClient === 'string'
        ? new Redis(redisUrlOrClient, { maxRetriesPerRequest: 3 })
        : redisUrlOrClient;

    if (this.ownsClient) {
      this.client.on('error', (err) => {
        this.logger.error(`RedisSessionsStore error: ${err.message}`);
      });
    }

    const heartbeatIntervalMs =
      options.heartbeatIntervalMs ??
      Math.max(5_000, Math.floor(this.ttlMs / 3));

    if (heartbeatIntervalMs > 0) {
      this.heartbeatTimer = setInterval(() => {
        void this.refreshLocalSessions().catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          this.logger.warn(`Failed to refresh Redis session TTLs: ${message}`);
        });
      }, heartbeatIntervalMs);
      this.heartbeatTimer.unref?.();
    }
  }

  async add(socketId: string): Promise<number> {
    const timestamp = this.now();
    const cutoff = timestamp - this.ttlMs;

    if (socketId) {
      this.localSocketIds.add(socketId);
      await this.client.zadd(this.key, timestamp, socketId);
    }
    await this.client.zremrangebyscore(this.key, '-inf', cutoff);
    return this.client.zcard(this.key);
  }

  async remove(socketId: string): Promise<number> {
    const cutoff = this.now() - this.ttlMs;

    if (socketId) {
      this.localSocketIds.delete(socketId);
      await this.client.zrem(this.key, socketId);
    }
    await this.client.zremrangebyscore(this.key, '-inf', cutoff);
    return this.client.zcard(this.key);
  }

  async count(): Promise<number> {
    const cutoff = this.now() - this.ttlMs;
    await this.client.zremrangebyscore(this.key, '-inf', cutoff);
    return this.client.zcard(this.key);
  }

  async refreshLocalSessions(): Promise<void> {
    const timestamp = this.now();
    const cutoff = timestamp - this.ttlMs;

    if (this.localSocketIds.size > 0) {
      const zaddArgs: (string | number)[] = [];
      for (const id of this.localSocketIds) {
        zaddArgs.push(timestamp, id);
      }
      await this.client.zadd(this.key, ...zaddArgs);
    }

    await this.client.zremrangebyscore(this.key, '-inf', cutoff);
  }

  async clear(): Promise<void> {
    const ids = Array.from(this.localSocketIds);
    this.localSocketIds.clear();
    if (ids.length > 0) {
      await this.client.zrem(this.key, ...ids);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    try {
      await this.clear();
      if (this.ownsClient) {
        await this.client.quit();
      }
    } catch {
      // Ignore shutdown errors if Redis is already closed
    }
  }
}
