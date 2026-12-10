# Architecture & Scalability Plan (Middle+)

## 1. Load Profile Analysis

Target scenario from the assessment specification:
- **1,000,000 messages / 24h** ≈ `11.57 msg/s` average; assuming a 10x peak-to-average burst factor, peak ≈ `115–150 msg/s`.
- **100,000 users / 24h** ≈ `1.16 users/s` arriving; assuming ~15–25 minutes average active tab session, peak concurrent WebSocket connections ≈ `1,500–4,000` (up to `10,000` under heavy concurrency).

> **Load Verification:** An executable HTTP + Socket.IO load test script is included at [`scripts/load-test.mjs`](scripts/load-test.mjs) (`npm run test:load`) to measure throughput (`req/s`), latency (`p50`/`p95`/`p99`), and WebSocket presence fan-out against a running environment. Production capacity at target scale should always be validated against the actual deployed infrastructure.

---

## 2. Implemented Scalability Foundations

1. **Coalesced WebSocket Broadcasts & Zero-Flicker Auth (`SessionsGateway`)**
   - Naive `server.emit('activeSessions')` on every connect/disconnect creates $O(N^2)$ outbound fan-out during reconnect storms (10,000 tabs reconnecting = 100,000,000 frames).
   - `SessionsGateway` immediately sends the authoritative count to the newly connected socket (`client.emit`) and coalesces global broadcasts into a `150ms` window (`WS_BROADCAST_INTERVAL_MS`), capping global broadcasts to at most ~6.7/sec regardless of connection churn.
   - Anonymous presence connections are allowed so `/login` tabs are counted in `activeSessions`, while private `inventoryChanged` broadcasts are isolated to the `authenticated` room. Clients rotate JWTs in-place via `auth:refresh` without dropping the socket.
2. **Redis-Backed Horizontal Socket.IO Scaling (`RedisIoAdapter` + `RedisSessionsStore` ZSET TTL)**
   - When `REDIS_URL` is configured (including in `docker-compose.yml`), `main.ts` / `realtime-main.ts` attach `@socket.io/redis-adapter` (`src/sessions/redis-io.adapter.ts`) and `SessionsModule` provides `RedisSessionsStore`.
   - `RedisSessionsStore` stores active socket IDs in a Redis **Sorted Set (`ZSET`)** keyed by last heartbeat timestamp (`ZADD` + `ZREMRANGEBYSCORE` + `ZCARD`), with a periodic pod heartbeat (`ttlMs / 3`, default `60s` TTL). Orphaned sessions from abruptly crashed pods (`SIGKILL`/OOM) expire automatically without drifting the global counter.
   - `SessionsGateway` coalesces both `activeSessions` (`150ms`) and `inventoryChanged` (`50ms`, deduplicated per entity/action/id) broadcasts.
3. **Database Indexing & DB-Level Pagination**
   - MySQL indexes on `orders(date)`, `orders(warehouse_id)`, `products(order_id)`, `products(type)`, `products(specification)`, `refresh_tokens(user_id)`, and `refresh_tokens(expires_at)` prevent full table scans.
   - `GET /api/orders` and `GET /api/products` support DB pagination (`?page=&limit=`, capped at `limit <= 100`) with `X-Total-Count`.
4. **In-Process Event-Driven Architecture (EDA)**
   - Domain events (`inventory.order.created`, `inventory.order.deleted`, `inventory.product.created`, `inventory.product.deleted`) decouple persistence services (`OrdersService`, `ProductsService`) from real-time transport (`SessionsGateway`).

---

## 3. Microservices Topology (`Inventory API` + `Realtime Gateway`)

The backend supports both single-process development (`SERVICE_ROLE=monolith`) and split microservice deployment in `docker-compose.yml`:

- **`backend` (`Inventory API`, `SERVICE_ROLE=api`, port `4000`)**: handles REST, GraphQL, Auth (issuing `httpOnly` `access_token` + rotating `refresh_token` cookies), and MySQL persistence via Prisma. Publishes domain events (`inventory.*`) over Redis Pub/Sub via `RedisEventBridgeService`.
- **`realtime-gateway` (`Realtime / Presence Microservice`, `SERVICE_ROLE=realtime`, port `4001`, `Dockerfile.realtime` -> `dist/realtime-main`)**: standalone, database-free NestJS process running `RealtimeGatewayModule` (Socket.IO + `@socket.io/redis-adapter` + `RedisSessionsStore` ZSET TTL + stateless `JwtVerifierService`), requiring only Redis and `JWT_ACCESS_SECRET` with zero MySQL/Prisma dependency.

```mermaid
flowchart LR
  Clients["Browser Tabs (Next.js)"] --> Gateway["API Gateway / Ingress"]
  Gateway -->|REST & GraphQL| InventoryAPI["Inventory Service (Orders, Products, Analytics)"]
  Gateway -->|WebSocket| PresenceWS["Realtime / Presence Service"]
  InventoryAPI --> MySQLWrite[("MySQL Primary")]
  InventoryAPI --> Outbox["Transactional Outbox"]
  Outbox --> Broker["Kafka / RabbitMQ"]
  Broker --> PresenceWS
  PresenceWS <--> Redis[("Redis (Presence + Socket.IO Adapter)")]
```

1. **Realtime / Presence Service**: First candidate for extraction. Already decoupled behind `RedisIoAdapter` + `RedisSessionsStore` and domain events.
2. **Inventory API Service**: Stateless HTTP/GraphQL pods behind a load balancer, scaling horizontally with MySQL read replicas.
3. **Transactional Outbox**: Replaces in-process `EventEmitter2` when `Inventory` and `Realtime` run in separate processes, guaranteeing at-least-once delivery of `inventoryChanged` events.

---

## 4. Evolution Path: Micro Frontend Architecture

Frontend domain modules (`src/features/orders`, `src/features/products`, `src/features/analytics`, `src/features/warehouses`, `src/components/ui`) maintain strict boundaries and communicate only through Redux/RTK Query contracts and URL routes:

```mermaid
flowchart TD
  Shell["App Shell (TopMenu + NavigationMenu + Auth/i18n/Socket)"]
  Shell --> ZoneOrders["Orders MFE (/orders)"]
  Shell --> ZoneProducts["Products MFE (/products)"]
  Shell --> ZoneAnalytics["Analytics & Map MFE (/analytics, /map)"]
  ZoneOrders --> SharedUI["Shared Package (@inventory/ui + @inventory/i18n)"]
  ZoneProducts --> SharedUI
  ZoneAnalytics --> SharedUI
```

- **Next.js Multi-Zones** (or Module Federation): domain routes can be deployed as independent Next.js apps routed behind the shell ingress, sharing UI primitives and API types via an internal workspace package.

---

## 5. WebAssembly (WASM) Scope & Trade-offs

- **Why WASM is NOT needed for small CRUD tables**: Fetching JSON and rendering 10–100 rows are I/O-bound and DOM-bound; JS/WASM boundary overhead is unnecessary for small datasets.
- **What IS implemented on the frontend**: To demonstrate the high-volume batch path, the frontend implements an AssemblyScript → WASM module (`wasm/inventory-calc.ts`) running inside a dedicated **Web Worker** (`src/workers/inventory.worker.ts`) with exact 64-bit integer-cent (`i64`) aggregation and a `BigInt` TypeScript fallback. This architecture scales directly to CPU-bound client batch imports (50,000–100,000+ CSV/XLSX rows) without blocking the 60fps UI thread.
