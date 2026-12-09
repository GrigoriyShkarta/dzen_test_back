# Architecture & Scalability Plan (Middle+)

## 1. Load Profile Analysis

Target scenario from the assessment specification:
- **1,000,000 messages / 24h** ≈ `11.57 msg/s` average; assuming a 10x peak-to-average burst factor, peak ≈ `115–150 msg/s`.
- **100,000 users / 24h** ≈ `1.16 users/s` arriving; assuming ~15–25 minutes average active tab session, peak concurrent WebSocket connections ≈ `1,500–4,000` (up to `10,000` under heavy concurrency).

> **Note:** Production capacity at this scale is **not** claimed without executing load tests (e.g., k6 / Artillery) against the deployed target infrastructure. The modular monolith below is designed so scaling bottlenecks are eliminated first and horizontal extraction is straightforward when metrics demand it.

---

## 2. Implemented Scalability Foundations

1. **Coalesced WebSocket Broadcasts (`SessionsGateway`)**
   - Naive `server.emit('activeSessions')` on every connect/disconnect creates $O(N^2)$ outbound fan-out during reconnect storms (10,000 tabs reconnecting = 100,000,000 frames).
   - `SessionsGateway` immediately sends the authoritative count to the newly connected socket (`client.emit`) and coalesces global broadcasts into a `150ms` window (`WS_BROADCAST_INTERVAL_MS`), capping global broadcasts to at most ~6.7/sec regardless of connection churn.
2. **Pluggable `SessionsStore` Abstraction**
   - `SessionsService` depends on the `SESSIONS_STORE` token (`SessionsStore` interface) rather than hardcoding `Set<string>`.
   - Single-node deployments use `InMemorySessionsStore`; multi-pod deployments swap in a Redis-backed `SessionsStore` + `@socket.io/redis-adapter` without touching business or gateway logic.
3. **Database Indexing & Optional DB-Level Pagination**
   - MySQL indexes on `orders(date)`, `products(order_id)`, `products(type)`, and `products(specification)` prevent full table scans.
   - `GET /api/orders` and `GET /api/products` support optional `?page=&limit=` (`skip` / `take` in Prisma, capped at `limit <= 100`), avoiding unbounded memory growth as catalog size scales.
4. **In-Process Event-Driven Architecture (EDA)**
   - Domain events (`inventory.order.created`, `inventory.order.deleted`, `inventory.product.created`, `inventory.product.deleted`) decouple persistence services (`OrdersService`, `ProductsService`) from real-time transport (`SessionsGateway`).

---

## 3. Evolution Path: Microservices

Start with the NestJS modular monolith; extract services only when independent scaling, failure isolation, or deployment cadence justifies the operational overhead:

```mermaid
flowchart LR
  Clients["Browser Tabs (Next.js)"] --> Gateway["API Gateway / Ingress"]
  Gateway -->|REST| InventoryAPI["Inventory Service (Orders & Products)"]
  Gateway -->|WebSocket| PresenceWS["Realtime / Presence Service"]
  InventoryAPI --> MySQLWrite[("MySQL Primary")]
  InventoryAPI --> Outbox["Transactional Outbox"]
  Outbox --> Broker["Kafka / RabbitMQ"]
  Broker --> PresenceWS
  PresenceWS <--> Redis[("Redis (Presence + Socket.IO Adapter)")]
```

1. **Realtime / Presence Service**: First candidate for extraction. Holds stateful WebSocket connections and uses `@socket.io/redis-adapter` + Redis hashes/sets with TTL to track active tabs across pods.
2. **Inventory API Service**: Stateless HTTP pods behind a load balancer, scaling horizontally with MySQL read replicas for `GET /api/orders` and `GET /api/products`.
3. **Transactional Outbox**: Replaces in-process `EventEmitter2` when `Inventory` and `Realtime` run in separate processes, guaranteeing at-least-once delivery of `inventoryChanged` events.

---

## 4. Evolution Path: Micro Frontend Architecture

Frontend domain modules (`src/features/orders`, `src/features/products`, `src/components/ui`) already maintain strict boundaries and communicate only through Redux/RTK Query contracts and URL routes:

```mermaid
flowchart TD
  Shell["App Shell (TopMenu + NavigationMenu + Auth/i18n/Socket)"]
  Shell --> ZoneOrders["Orders MFE (/orders)"]
  Shell --> ZoneProducts["Products MFE (/products)"]
  ZoneOrders --> SharedUI["Shared Package (@inventory/ui + @inventory/i18n)"]
  ZoneProducts --> SharedUI
```

- **Next.js Multi-Zones** (or Module Federation): `orders` and `products` can be deployed as independent Next.js apps routed behind the shell ingress (`/orders/*`, `/products/*`), sharing UI primitives (`src/components/ui`), formatting helpers, and API types via an internal workspace package.

---

## 5. WebAssembly (WASM) Evaluation

- **Why WASM is NOT used for current CRUD**: Fetching JSON, sorting 20–100 rows, and rendering DOM nodes are I/O-bound and DOM-bound; JS/WASM boundary serialization overhead would be slower than native V8 JIT.
- **Where WASM makes sense at scale**: Client-side CPU-bound batch operations (e.g., parsing/validating 100k+ CSV/Excel rows before bulk order import, or generating large binary XLSX/PDF reports inside a **Web Worker + Rust/WASM** module) so the main UI thread stays at 60fps.
