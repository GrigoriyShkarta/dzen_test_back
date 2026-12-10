/**
 * Lightweight HTTP + Socket.IO load test script for Orders & Products backend.
 * Usage:
 *   npm run test:load
 *   LOAD_TEST_URL=http://localhost:4000 LOAD_TEST_REQUESTS=300 LOAD_TEST_CONCURRENCY=25 LOAD_TEST_WS_CLIENTS=20 npm run test:load
 */
import { performance } from 'node:perf_hooks';
import { io } from 'socket.io-client';

const BASE_URL = (process.env.LOAD_TEST_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);
const EMAIL = process.env.LOAD_TEST_EMAIL ?? 'demo@inventory.local';
const PASSWORD = process.env.LOAD_TEST_PASSWORD ?? 'Demo1234!';
const TOTAL_REQUESTS = Number(process.env.LOAD_TEST_REQUESTS ?? 200);
const CONCURRENCY = Number(process.env.LOAD_TEST_CONCURRENCY ?? 20);
const WS_CLIENTS = Number(process.env.LOAD_TEST_WS_CLIENTS ?? 15);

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

async function runHttpBenchmark(token) {
  const endpoints = [
    `${BASE_URL}/api/orders?page=1&limit=10`,
    `${BASE_URL}/api/products?page=1&limit=10`,
    `${BASE_URL}/api/warehouses`,
  ];

  const latencies = [];
  let errors = 0;
  let completed = 0;

  const start = performance.now();

  async function worker() {
    while (true) {
      const idx = completed++;
      if (idx >= TOTAL_REQUESTS) break;
      const url = endpoints[idx % endpoints.length];
      const reqStart = performance.now();
      try {
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          errors++;
        } else {
          await res.arrayBuffer();
        }
      } catch {
        errors++;
      } finally {
        latencies.push(performance.now() - reqStart);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedSec = (performance.now() - start) / 1000;
  latencies.sort((a, b) => a - b);

  return {
    totalRequests: TOTAL_REQUESTS,
    concurrency: CONCURRENCY,
    errors,
    rps: Number((TOTAL_REQUESTS / elapsedSec).toFixed(1)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  };
}

async function runSocketBenchmark(token) {
  const clients = [];
  let maxObservedCount = 0;
  let broadcastFrames = 0;
  const start = performance.now();

  try {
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
            5000,
          );

          client.on('activeSessions', (payload) => {
            broadcastFrames++;
            if (typeof payload?.count === 'number') {
              maxObservedCount = Math.max(maxObservedCount, payload.count);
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

    // Wait one coalescing window (150ms) + buffer for global broadcast
    await new Promise((r) => setTimeout(r, 350));
    const connectElapsedMs = Number((performance.now() - start).toFixed(1));

    return {
      wsClients: WS_CLIENTS,
      connectElapsedMs,
      maxObservedCount,
      broadcastFrames,
    };
  } finally {
    clients.forEach((c) => c.disconnect());
  }
}

async function main() {
  console.log(`Running load test against ${BASE_URL}...`);
  const token = await login();
  const httpStats = await runHttpBenchmark(token);
  const wsStats = await runSocketBenchmark(token);

  console.log('\n--- HTTP Benchmark ---');
  console.table(httpStats);
  console.log('\n--- Socket.IO Presence Benchmark ---');
  console.table(wsStats);

  if (httpStats.errors > 0 || wsStats.maxObservedCount < WS_CLIENTS) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
