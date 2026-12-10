/**
 * HTTP (Read + Write) + Socket.IO load & soak test script for Orders & Products backend.
 *
 * Profiles:
 *   LOAD_TEST_PROFILE=smoke  (default: 200 reqs, 20 concurrency, 15 WS, 5% writes)
 *   LOAD_TEST_PROFILE=peak   (2000 reqs, 100 concurrency, 200 WS, 10% writes)
 *   LOAD_TEST_PROFILE=soak   (duration-based: 60s sustained traffic, 40 concurrency, 100 WS, 10% writes)
 *
 * Usage:
 *   npm run test:load
 *   LOAD_TEST_PROFILE=peak npm run test:load
 *   LOAD_TEST_PROFILE=soak LOAD_TEST_DURATION_SEC=120 npm run test:load
 */
import { performance } from 'node:perf_hooks';
import { io } from 'socket.io-client';

const PROFILES = {
  smoke: { requests: 200, concurrency: 20, wsClients: 15, writeRatio: 0.05, durationSec: 0 },
  peak: { requests: 2000, concurrency: 100, wsClients: 200, writeRatio: 0.1, durationSec: 0 },
  soak: { requests: 0, concurrency: 40, wsClients: 100, writeRatio: 0.1, durationSec: 60 },
};

const PROFILE_NAME = (process.env.LOAD_TEST_PROFILE ?? 'smoke').toLowerCase();
const profile = PROFILES[PROFILE_NAME] ?? PROFILES.smoke;

const BASE_URL = (process.env.LOAD_TEST_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);
const EMAIL = process.env.LOAD_TEST_EMAIL ?? 'demo@inventory.local';
const PASSWORD = process.env.LOAD_TEST_PASSWORD ?? 'Demo1234!';
const TOTAL_REQUESTS = Number(
  process.env.LOAD_TEST_REQUESTS ?? profile.requests,
);
const CONCURRENCY = Number(
  process.env.LOAD_TEST_CONCURRENCY ?? profile.concurrency,
);
const WS_CLIENTS = Number(
  process.env.LOAD_TEST_WS_CLIENTS ?? profile.wsClients,
);
const WRITE_RATIO = Number(
  process.env.LOAD_TEST_WRITE_RATIO ?? profile.writeRatio,
);
const DURATION_SEC = Number(
  process.env.LOAD_TEST_DURATION_SEC ?? profile.durationSec,
);
const SLO_P95_MS = Number(process.env.LOAD_TEST_SLO_P95_MS ?? 500);
const SLO_MAX_ERROR_RATE = Number(process.env.LOAD_TEST_SLO_ERROR_RATE ?? 0.01);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1,
  );
  return Number(sorted[idx].toFixed(2));
}

async function login() {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Login failed with status ${res.status}`);
  }
  const body = await res.json();
  return body.accessToken;
}

async function getFirstWarehouseId(token) {
  const res = await fetch(`${BASE_URL}/api/warehouses`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return 1;
  const list = await res.json();
  return Array.isArray(list) && list[0]?.id ? list[0].id : 1;
}

async function runHttpBenchmark(token, warehouseId) {
  const readEndpoints = [
    `${BASE_URL}/api/orders?page=1&limit=10`,
    `${BASE_URL}/api/products?page=1&limit=10`,
    `${BASE_URL}/api/warehouses`,
  ];

  const latencies = [];
  let errors = 0;
  let readCount = 0;
  let writeCount = 0;
  let dispatched = 0;

  const start = performance.now();
  const deadline =
    DURATION_SEC > 0 ? start + DURATION_SEC * 1000 : Number.POSITIVE_INFINITY;

  async function executeWrite(seq) {
    const createRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: `LoadTest Order #${seq}`,
        description: 'Automated load test record',
        warehouseId,
      }),
    });

    if (!createRes.ok) {
      errors++;
      return;
    }

    const created = await createRes.json();
    if (created?.id) {
      const delRes = await fetch(`${BASE_URL}/api/orders/${created.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!delRes.ok) {
        errors++;
      }
    }
  }

  async function worker() {
    while (true) {
      if (DURATION_SEC > 0) {
        if (performance.now() >= deadline) break;
      } else if (dispatched >= TOTAL_REQUESTS) {
        break;
      }

      const idx = dispatched++;
      const isWrite = WRITE_RATIO > 0 && (idx % 100) / 100 < WRITE_RATIO;
      const reqStart = performance.now();

      try {
        if (isWrite) {
          writeCount++;
          await executeWrite(idx);
        } else {
          readCount++;
          const url = readEndpoints[idx % readEndpoints.length];
          const res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) {
            errors++;
          } else {
            await res.arrayBuffer();
          }
        }
      } catch {
        errors++;
      } finally {
        latencies.push(performance.now() - reqStart);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedSec = Math.max((performance.now() - start) / 1000, 0.001);
  latencies.sort((a, b) => a - b);

  const totalCompleted = readCount + writeCount;
  const errorRate = totalCompleted > 0 ? errors / totalCompleted : 0;

  return {
    profile: PROFILE_NAME,
    totalCompleted,
    readCount,
    writeCount,
    concurrency: CONCURRENCY,
    elapsedSec: Number(elapsedSec.toFixed(2)),
    errors,
    errorRate: Number((errorRate * 100).toFixed(2)),
    rps: Number((totalCompleted / elapsedSec).toFixed(1)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  };
}

async function openSocketPool(token) {
  const clients = [];
  let maxObservedCount = 0;
  let broadcastFrames = 0;
  let inventoryEvents = 0;
  let unexpectedDisconnects = 0;
  let shuttingDown = false;
  const start = performance.now();

  await Promise.all(
    Array.from({ length: WS_CLIENTS }, () => {
      return new Promise((resolve, reject) => {
        const client = io(BASE_URL, {
          transports: ['websocket'],
          auth: { token },
          reconnection: false,
        });
        clients.push(client);

        const timeout = setTimeout(
          () => reject(new Error('WS connect timeout')),
          10_000,
        );

        client.on('activeSessions', (payload) => {
          broadcastFrames++;
          if (typeof payload?.count === 'number') {
            maxObservedCount = Math.max(maxObservedCount, payload.count);
          }
        });

        client.on('inventoryChanged', () => {
          inventoryEvents++;
        });

        client.on('disconnect', () => {
          if (!shuttingDown) {
            unexpectedDisconnects++;
          }
        });

        client.once('connect', () => {
          clearTimeout(timeout);
          resolve(undefined);
        });
        client.once('connect_error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });
    }),
  );

  const connectElapsedMs = Number((performance.now() - start).toFixed(1));

  return {
    async closeAndCollect() {
      // Wait coalescing window + buffer for final presence/inventory frames
      await new Promise((r) => setTimeout(r, 350));
      const holdDurationSec = Number(
        ((performance.now() - start) / 1000).toFixed(2),
      );
      shuttingDown = true;
      clients.forEach((c) => c.disconnect());

      return {
        wsClients: WS_CLIENTS,
        connectElapsedMs,
        holdDurationSec,
        maxObservedCount,
        broadcastFrames,
        inventoryEvents,
        unexpectedDisconnects,
      };
    },
  };
}

async function main() {
  console.log(
    `Running load test [profile=${PROFILE_NAME}] against ${BASE_URL}...`,
  );
  const token = await login();
  const warehouseId = await getFirstWarehouseId(token);

  // Open WebSocket pool BEFORE HTTP traffic and keep all connections alive
  // for the entire duration of the HTTP/soak benchmark.
  const wsPool = await openSocketPool(token);
  let httpStats;
  let wsStats;
  try {
    httpStats = await runHttpBenchmark(token, warehouseId);
  } finally {
    wsStats = await wsPool.closeAndCollect();
  }

  console.log('\n--- HTTP Benchmark (Read + Write Mix) ---');
  console.table(httpStats);
  console.log('\n--- Socket.IO Presence & Event Benchmark (Sustained) ---');
  console.table(wsStats);

  const sloFailures = [];
  if (httpStats.p95Ms > SLO_P95_MS) {
    sloFailures.push(`p95 ${httpStats.p95Ms}ms > SLO ${SLO_P95_MS}ms`);
  }
  if (httpStats.errorRate / 100 > SLO_MAX_ERROR_RATE) {
    sloFailures.push(
      `errorRate ${httpStats.errorRate}% > SLO ${SLO_MAX_ERROR_RATE * 100}%`,
    );
  }
  if (wsStats.maxObservedCount < WS_CLIENTS) {
    sloFailures.push(
      `maxObservedCount ${wsStats.maxObservedCount} < ${WS_CLIENTS}`,
    );
  }
  if (wsStats.unexpectedDisconnects > 0) {
    sloFailures.push(
      `unexpectedDisconnects ${wsStats.unexpectedDisconnects} > 0`,
    );
  }

  if (sloFailures.length > 0) {
    console.error('\nSLO violations:', sloFailures.join('; '));
    process.exitCode = 1;
  } else {
    console.log('\nAll SLO checks passed.');
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
