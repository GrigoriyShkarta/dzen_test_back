import type Redis from 'ioredis';
import { RedisSessionsStore } from './sessions.store';

function createFakeRedisZSetClient() {
  const zsets = new Map<string, Map<string, number>>();

  const getSet = (key: string) => {
    let set = zsets.get(key);
    if (!set) {
      set = new Map<string, number>();
      zsets.set(key, set);
    }
    return set;
  };

  return {
    zadd: jest.fn((key: string, ...args: (string | number)[]) => {
      const set = getSet(key);
      for (let i = 0; i < args.length; i += 2) {
        const score = Number(args[i]);
        const member = String(args[i + 1]);
        set.set(member, score);
      }
      return Promise.resolve(set.size);
    }),
    zrem: jest.fn((key: string, ...members: string[]) => {
      const set = getSet(key);
      let removed = 0;
      for (const member of members) {
        if (set.delete(member)) removed++;
      }
      return Promise.resolve(removed);
    }),
    zremrangebyscore: jest.fn(
      (key: string, _min: string | number, max: number) => {
        const set = getSet(key);
        let removed = 0;
        for (const [member, score] of set.entries()) {
          if (score <= max) {
            set.delete(member);
            removed++;
          }
        }
        return Promise.resolve(removed);
      },
    ),
    zcard: jest.fn((key: string) => Promise.resolve(getSet(key).size)),
    quit: jest.fn(() => Promise.resolve('OK')),
    on: jest.fn(),
  };
}

describe('RedisSessionsStore (ZSET with TTL & heartbeat)', () => {
  it('evicts stale sessions from crashed pods once TTL elapses while preserving heartbeated sessions', async () => {
    const fakeRedis = createFakeRedisZSetClient();
    let currentTime = 1_000_000;

    const podA = new RedisSessionsStore(fakeRedis as unknown as Redis, {
      key: 'test:sessions',
      ttlMs: 30_000,
      heartbeatIntervalMs: 0,
      now: () => currentTime,
    });
    const podB = new RedisSessionsStore(fakeRedis as unknown as Redis, {
      key: 'test:sessions',
      ttlMs: 30_000,
      heartbeatIntervalMs: 0,
      now: () => currentTime,
    });

    expect(await podA.add('sock-a-1')).toBe(1);
    expect(await podB.add('sock-b-1')).toBe(2);

    // 20s later: Pod A heartbeats its local sessions, Pod B crashes without cleanup
    currentTime += 20_000;
    await podA.refreshLocalSessions();
    expect(await podA.count()).toBe(2);

    // Another 15s later (35s since Pod B last touched Redis): Pod B's orphaned session is evicted
    currentTime += 15_000;
    expect(await podA.count()).toBe(1);

    await podA.onModuleDestroy();
    expect(await podA.count()).toBe(0);
  });
});
