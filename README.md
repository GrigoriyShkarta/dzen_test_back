# Orders & Products — NestJS Backend

Modular monolith backend built with **NestJS 11**, **TypeScript (strict mode)**, **Prisma ORM**, **MySQL 8.4**, **Redis + `@socket.io/redis-adapter`**, **GraphQL (Apollo Server)**, **JWT Auth (access + httpOnly refresh rotation)**, **class-validator**, and **Swagger/OpenAPI**.

## Architecture

- `src/config/` — Startup environment validation (`PORT`, `DATABASE_URL`, `REDIS_URL`, `CORS_ORIGINS`, `NODE_ENV`, and fail-fast `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` validation in production).
- `src/database/` — Global `PrismaModule` & `PrismaService` with graceful connect/disconnect lifecycle.
- `src/common/` — Centralized `HttpExceptionFilter`, security headers middleware, domain events (`EventEmitter2`), and shared Swagger DTOs.
- `src/auth/` — JWT authentication (`scrypt` + `timingSafeEqual`), access token + `httpOnly` refresh cookie rotation with reuse detection, profile update, and password change.
- `src/orders/` — REST endpoints for orders, decimal-safe total aggregation (`Prisma.Decimal`), optional DB pagination (`?page=&limit=`), and transactional cascade deletion.
- `src/products/` — REST endpoints for products, database-level type/specification/search filtering, distinct filter values, and `CloudinaryService` (signed image uploads with magic-byte validation and 5 MB limit).
- `src/analytics/` — Aggregated KPI and time-series inventory analytics (REST + GraphQL).
- `src/warehouses/` — Warehouse locations and per-warehouse order/product rollups (REST + GraphQL).
- `src/graphql/` — Code-first Apollo GraphQL schema (`POST /api/graphql`) for `analytics` and `warehouses`.
- `src/sessions/` — `SessionsService`, `SessionsGateway` (Socket.IO with public presence on `/login`, `auth:refresh`/`auth:logout` without reconnect flicker, per-IP connection limits, 150ms coalesced broadcasts), `RedisSessionsStore`, and `RedisIoAdapter` (`@socket.io/redis-adapter`).
- `src/health/` — `GET /api/health` readiness endpoint verifying database connectivity.

## Database & MySQL Workbench Schema

- Prisma schema: [`prisma/schema.prisma`](prisma/schema.prisma)
- Migrations: [`prisma/migrations/`](prisma/migrations/)
- MySQL Workbench-compatible SQL DDL (all 6 tables, synchronized with Prisma — open via *File → Import → Reverse Engineer MySQL Create Script*): [`database/schema.sql`](database/schema.sql)
- Idempotent seed script (creates demo user `demo@inventory.local` / `Demo1234!`): [`prisma/seed.ts`](prisma/seed.ts)

### Entities (6 tables)

1. **`warehouses`** (`id`, `name`, `city`, `address`, `latitude`, `longitude`, unique `(name, city)`)
2. **`orders`** (`id`, `title`, `description`, `date`, `warehouse_id` -> `warehouses.id ON DELETE SET NULL`)
3. **`users`** (`id`, `email` unique, `name`, `password_hash`, `role`)
4. **`refresh_tokens`** (`id`, `token_hash` unique, `user_id` -> `users.id ON DELETE CASCADE`, `expires_at`, `revoked_at`)
5. **`products`** (`id`, `serial_number`, `is_new`, `photo`, `title`, `type`, `specification`, `guarantee_start`, `guarantee_end`, `date`, `order_id` -> `orders.id ON DELETE CASCADE`)
6. **`product_prices`** (`id`, `product_id` -> `products.id ON DELETE CASCADE`, `value DECIMAL(12,2)`, `symbol`, `is_default`, unique `(product_id, symbol)`)

## Environment Variables

Copy `.env.example` to `.env`:

```env
NODE_ENV=development
PORT=4000
DATABASE_URL="mysql://dzen_user:dzen_password@localhost:3306/dzen_inventory"
# Optional: enables @socket.io/redis-adapter + RedisSessionsStore for horizontal scaling
# REDIS_URL="redis://localhost:6379"
CORS_ORIGINS="http://localhost:3000"
JWT_ACCESS_SECRET="change-me-dev-access-secret-min-16"
JWT_REFRESH_SECRET="change-me-dev-refresh-secret-min-16"
JWT_ACCESS_EXPIRES_IN="15m"
JWT_REFRESH_EXPIRES_IN="7d"
COOKIE_SECURE="false"
COOKIE_SAME_SITE="lax" # Use "none" with COOKIE_SECURE="true" for cross-domain deployments (e.g. Vercel + Render)

# Optional: Cloudinary credentials for product image uploads (POST /api/products/upload-image)
# CLOUDINARY_URL="cloudinary://<api_key>:<api_secret>@<cloud_name>"
# CLOUDINARY_CLOUD_NAME=""
# CLOUDINARY_API_KEY=""
# CLOUDINARY_API_SECRET=""
# CLOUDINARY_FOLDER="inventory-products"
```

> In `NODE_ENV=production`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must be explicitly configured (min 16 chars, distinct, and not placeholder `dev-only-*`/`local-dev-*`/`change-me-*` values) or startup fails immediately.

## API Endpoints

Swagger UI is available at `http://localhost:4000/api/docs` (in non-production or with `ENABLE_SWAGGER=true`).

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Register a new user and issue JWT + refresh cookie |
| `POST` | `/api/auth/login` | Authenticate user and issue JWT + refresh cookie |
| `POST` | `/api/auth/refresh` | Rotate `httpOnly` refresh cookie and issue new access token |
| `POST` | `/api/auth/logout` | Revoke refresh token and clear cookie |
| `GET` / `PATCH` | `/api/auth/me` | Get or update authenticated user profile |
| `PATCH` | `/api/auth/password` | Change password and revoke existing refresh tokens |
| `GET` | `/api/orders` | List orders (`?search=&page=&limit=`) with `productsCount` & `totals` |
| `GET` | `/api/orders/:id` | Get order details and associated products |
| `POST` | `/api/orders` | Create an order |
| `DELETE` | `/api/orders/:id` | Delete an order and cascade its products transactionally |
| `GET` | `/api/products` | List products (`?type=&specification=&search=&page=&limit=`) |
| `GET` | `/api/products/types` | List distinct `types` and `specifications` |
| `POST` | `/api/products/upload-image` | Upload a product image (`multipart/form-data`, JPEG/PNG/WebP ≤ 5 MB) to Cloudinary |
| `POST` | `/api/products` | Create a product attached to an order |
| `DELETE` | `/api/products/:id` | Delete a product |
| `GET` | `/api/analytics/summary` | Inventory KPI & chart analytics |
| `GET` | `/api/warehouses` | Warehouse list with order/product aggregates |
| `POST` | `/api/graphql` | Apollo GraphQL endpoint (`analyticsSummary`, `warehouses`) |
| `GET` | `/api/health` | Health and database readiness check |

### Socket.IO Events

- Server → All connected tabs (including `/login`): `activeSessions` → `{ "count": number }`
- Server → Authenticated room only: `inventoryChanged` → `{ entity, action, orderId, productId?, timestamp }`
- Client → Server: `sessions:sync` to immediately fetch the authoritative active-tab count, `auth:refresh` (`{ token }`) to authenticate/refresh JWT over an existing socket without reconnecting, and `auth:logout` to leave the authenticated room while keeping presence active.

## Local Development

```bash
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run start:dev
```

## Docker Compose

Start MySQL 8.4 + Redis 7 + NestJS backend (set strong `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in `.env`):

```bash
docker compose up --build
```

Seeding is intentionally **not** run automatically on production container start. To seed demo data manually:

```bash
docker compose exec backend node dist-seed/seed.js
```

## Testing, Load Testing & Quality Gates

```bash
npm run lint
npm run build
npm test
npm run test:e2e
npm run test:load      # HTTP + Socket.IO load benchmark against running server
npm run check
```

## Architecture & Scalability (Middle+)

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for load calculations (`1M messages / 24h`, `100k users / 24h`), Redis Socket.IO scaling, coalesced broadcasting, load testing, and evolution paths for **Microservices**, **Micro Frontends**, and **WebAssembly**.
