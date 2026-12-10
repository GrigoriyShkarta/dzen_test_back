import type Redis from 'ioredis';
import { SessionsService } from './sessions.service';
import { RedisSessionsStore } from './sessions.store';

describe('SessionsService', () => {
  let service: SessionsService;

  beforeEach(() => {
    service = new SessionsService();
  });

  it('tracks unique connected sessions across multiple clients', async () => {
    expect(await service.getActiveCount()).toBe(0);
    expect(await service.addSession('tab-1')).toBe(1);
    expect(await service.addSession('tab-2')).toBe(2);
    expect(await service.getActiveCount()).toBe(2);
  });

  it('treats duplicate connection events for the same socket id as idempotent', async () => {
    await service.addSession('tab-1');
    expect(await service.addSession('tab-1')).toBe(1);
  });

  it('handles repeated disconnects without negative counts', async () => {
    await service.addSession('tab-1');
    expect(await service.removeSession('tab-1')).toBe(0);
    expect(await service.removeSession('tab-1')).toBe(0);
    expect(await service.removeSession('unknown-tab')).toBe(0);
  });

  it('supports RedisSessionsStore for multi-pod active session counting', async () => {
    const backedSet = new Set<string>();
    const mockRedis = {
      sadd: jest.fn((_key: string, id: string) => {
        backedSet.add(id);
        return Promise.resolve(1);
      }),
      srem: jest.fn((_key: string, ...ids: string[]) => {
        ids.forEach((id) => backedSet.delete(id));
        return Promise.resolve(ids.length);
      }),
      scard: jest.fn(() => Promise.resolve(backedSet.size)),
      quit: jest.fn(() => Promise.resolve('OK')),
    } as unknown as Redis;

    const redisStore = new RedisSessionsStore(mockRedis, 'test:sessions');
    const redisService = new SessionsService(redisStore);

    expect(await redisService.addSession('pod1-sock1')).toBe(1);
    expect(await redisService.addSession('pod1-sock2')).toBe(2);
    expect(await redisService.getActiveCount()).toBe(2);
    expect(await redisService.removeSession('pod1-sock1')).toBe(1);

    await redisStore.onModuleDestroy();
    expect(backedSet.size).toBe(0);
  });
});
