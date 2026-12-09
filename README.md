# Orders & Products — NestJS Backend

Modular monolith backend built with **NestJS**, **TypeScript (strict mode)**, **Prisma ORM**, **MySQL**, **Socket.IO**, **class-validator**, and **Swagger/OpenAPI**.

## Architecture

- `src/config/` — Startup environment validation (`PORT`, `DATABASE_URL`, `CORS_ORIGINS`, `NODE_ENV`).
- `src/database/` — Global `PrismaModule` & `PrismaService` with graceful connect/disconnect lifecycle.
- `src/common/` — Centralized `HttpExceptionFilter` (normalizes HTTP and Prisma errors without leaking internals) and shared Swagger DTOs.
- `src/orders/` — REST endpoints for orders, decimal-safe total aggregation (`Prisma.Decimal`), and transactional cascade deletion.
- `src/products/` — REST endpoints for products, database-level type/specification/search filtering, and distinct filter values.
- `src/sessions/` — `SessionsService` + `SessionsGateway` (Socket.IO) emitting authoritative `activeSessions` counts (`{ count }`) across connected browser tabs.
- `src/health/` — `GET /api/health` readiness endpoint verifying database connectivity.

## Database & MySQL Workbench Schema

- Prisma schema: [`prisma/schema.prisma`](prisma/schema.prisma)
- Initial migration: [`prisma/migrations/20261208000000_init/migration.sql`](prisma/migrations/20261208000000_init/migration.sql)
- MySQL Workbench-compatible SQL DDL (for reverse-engineering / EER diagram inspection): [`database/schema.sql`](database/schema.sql)
- Idempotent seed script: [`prisma/seed.ts`](prisma/seed.ts)

### Entities

1. **`orders`** (`id`, `title`, `description`, `date`, `created_at`, `updated_at`)
2. **`products`** (`id`, `serial_number`, `is_new`, `photo`, `title`, `type`, `specification`, `guarantee_start`, `guarantee_end`, `date`, `order_id` -> `orders.id ON DELETE CASCADE`)
3. **`product_prices`** (`id`, `product_id` -> `products.id ON DELETE CASCADE`, `value DECIMAL(12,2)`, `symbol`, `is_default`, unique `(product_id, symbol)`)

## Environment Variables

Copy `.env.example` to `.env`:

```env
NODE_ENV=development
PORT=4000
DATABASE_URL="mysql://dzen_user:dzen_password@localhost:3306/dzen_inventory"
CORS_ORIGINS="http://localhost:3000"
```

## API Endpoints

Swagger UI is available at `http://localhost:4000/api/docs`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/orders` | List orders with `productsCount` and decimal-safe `totals` |
| `GET` | `/api/orders/:id` | Get order details and associated products |
| `POST` | `/api/orders` | Create an order |
| `DELETE` | `/api/orders/:id` | Delete an order and cascade its products transactionally |
| `GET` | `/api/products` | List products (`?type=&specification=&search=`) |
| `GET` | `/api/products/types` | List distinct `types` and `specifications` |
| `POST` | `/api/products` | Create a product attached to an order |
| `DELETE` | `/api/products/:id` | Delete a product |
| `GET` | `/api/health` | Health and database readiness check |

### Socket.IO Events

- Event emitted by server on connect/disconnect: `activeSessions` -> `{ "count": number }`

## Local Development

```bash
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run start:dev
```

## Docker Compose

Start MySQL 8.4 + NestJS backend (runs migrations and idempotent seed automatically):

```bash
docker compose up --build
```

## Testing & Quality Gates

```bash
npm run lint
npm run build
npm test
npm run test:e2e
npm run check
```

## Architecture & Scalability (Middle+)

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for load calculations (`1M messages / 24h`, `100k users / 24h`), coalesced WebSocket broadcasting, `SessionsStore` abstraction, optional DB pagination, and evolution paths for **Microservices**, **Micro Frontends**, and **WebAssembly**.
