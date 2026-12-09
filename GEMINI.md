# Backend Agent Rules — Orders & Products

## 1. Role and objective

Act as a Senior Backend Engineer responsible for implementing the backend of the Orders & Products assessment project.

The target is Middle+ engineering quality. Prioritize a well-designed domain model, clear module boundaries, data integrity, API correctness, testability, security, and operational reliability.

Do not overengineer the application. Start with a modular monolith and introduce distributed infrastructure only when it solves an identified requirement.

Before implementation, inspect the repository, existing source code, package configuration, Docker setup, database schema, and frontend API expectations.

## 2. Technology stack

Use:

- NestJS with TypeScript in strict mode.
- Node.js LTS compatible with the selected NestJS release.
- MySQL as the relational database.
- Prisma ORM for schema management, migrations, and typed database access.
- REST API for application resources.
- Socket.IO through NestJS WebSocket Gateway for active-tab counting.
- class-validator and class-transformer for DTO validation and transformation.
- Swagger/OpenAPI for API documentation.
- Jest for unit and integration tests, following the NestJS ecosystem.
- Docker and Docker Compose for local and production-like execution.
- ESLint and Prettier for consistent code quality.

Use compatible, stable dependency versions. Do not introduce duplicate validation, ORM, or WebSocket libraries without a justified reason.

## 3. Architecture

Use a modular monolith organized by business domain.

Suggested structure:

src/
  main.ts
  app.module.ts
  config/
  common/
    filters/
    interceptors/
    decorators/
    pipes/
    exceptions/
  database/
    prisma.module.ts
    prisma.service.ts
  orders/
    orders.module.ts
    orders.controller.ts
    orders.service.ts
    orders.repository.ts
    dto/
  products/
    products.module.ts
    products.controller.ts
    products.service.ts
    products.repository.ts
    dto/
  sessions/
    sessions.module.ts
    sessions.gateway.ts
    sessions.service.ts
  health/
    health.module.ts
    health.controller.ts

This is a suggested structure, not a requirement to create unnecessary layers or empty files.

Responsibilities:
- Controllers handle HTTP transport, route parameters, and request DTOs.
- Services implement business rules and coordinate operations.
- Repositories encapsulate complex persistence logic when a dedicated abstraction is justified.
- DTOs define and validate external input and output contracts.
- Prisma provides database access and transaction support.
- WebSocket gateways handle connection events and emit real-time updates.
- Session-counting logic belongs in a dedicated service rather than being scattered across gateways and controllers.

Avoid generic base classes, unnecessary interfaces, and abstractions that add indirection without value. Do not create one giant service containing all application logic.

## 4. Domain model and database

Design a relational model for Orders and Products based on the supplied task requirements and the actual sample data.

At minimum, represent:
- Orders with a unique identifier, name, creation date, and associated products.
- Products with a unique identifier, name, type, warranty information, prices, and a reference to their order.

The relationship is one order to many products unless the supplied data establishes otherwise.

Database rules:
- Use appropriate primary keys, foreign keys, indexes, unique constraints, and nullability.
- Use an explicit deletion policy for products belonging to a deleted order.
- Preserve referential integrity.
- Avoid N+1 query patterns.
- Use decimal-safe database types for monetary amounts rather than floating-point database columns.
- Define date and timestamp semantics explicitly.
- Use migrations as the source of truth for schema changes.
- Do not rely on automatic schema synchronization in production.
- Do not reset or delete existing data as part of ordinary application startup.
- Avoid storing redundant values that can be derived from related records unless there is a documented performance or business reason.

Inspect the sample app.js or equivalent fixture if available. Do not invent domain fields, product categories, currency rules, or example records when the original source data is missing.

Generate a database schema or ER diagram that can be inspected in MySQL Workbench, as required by the assessment. Document how the schema relates to Prisma models and migrations.

## 5. REST API design

Provide a consistent, documented API for the frontend.

The API must support:
- Retrieving orders and their product counts and monetary totals.
- Retrieving order details and associated products.
- Deleting an order.
- Retrieving products with their associated order information.
- Filtering products by type.
- Retrieving available product types if the UI requires a dynamic filter.
- A health endpoint for deployment checks.

Use conventional resource-oriented routes, appropriate HTTP methods, status codes, and response structures.

Illustrative endpoints:

GET /api/orders
GET /api/orders/:id
DELETE /api/orders/:id
GET /api/products
GET /api/products?type=...
GET /api/products/types
GET /api/health

Adjust these routes to the existing project conventions if necessary.

API rules:
- Use explicit request DTOs.
- Validate route parameters and query parameters.
- Reject invalid input with consistent error responses.
- Return appropriate 404 responses for missing resources.
- Prevent invalid deletion behavior and define the expected handling of orders with products.
- Do not expose internal database errors, stack traces, or implementation details.
- Avoid returning entire database entities when a smaller response DTO is sufficient.
- Document response schemas and error cases using Swagger.
- Ensure the frontend and backend agree on field names, nullable fields, date formats, and monetary types.

Do not implement GraphQL as a replacement for REST. REST is explicitly required. Add another API paradigm only if there is a concrete, assessment-relevant reason.

## 6. Business logic

### Orders

The backend must provide enough information for the frontend to display:
- Order name.
- Number of associated products.
- Creation date.
- Total value in both required currencies.
- Order details and associated products.

Calculate totals consistently using the persisted product prices and the defined currency rules.

Avoid floating-point arithmetic for financial calculations. Use decimal-safe operations and serialize monetary values according to an explicit API contract.

If totals are derived from products, avoid storing duplicated totals unless there is a documented reason.

Deletion must preserve database integrity. Choose and document an appropriate policy for related products, consistent with the supplied requirements. Use a database transaction when multiple writes are needed to preserve consistency.

### Products

Return product information required by the frontend:
- Name.
- Type.
- Warranty dates.
- Prices in the required currencies.
- Associated order name or identifier.

Support validated filtering by product type. Use database-level filtering rather than fetching the full dataset when the query can be performed efficiently by MySQL.

Use appropriate joins or Prisma relation queries to avoid N+1 queries.

### Dates and currencies

- Define whether stored timestamps use UTC.
- Distinguish date-only warranty values from timestamps representing instants.
- Keep formatting responsibilities clear between the API and frontend.
- Do not hardcode an exchange rate or assume a conversion formula without a specified business rule.
- If the source data already contains two currency values, preserve their intended meanings.
- If conversion is required, make the exchange-rate source, precision, and rounding policy explicit.

## 7. Validation and error handling

- Validate all externally supplied input at the API boundary.
- Use typed DTOs instead of accepting arbitrary request bodies.
- Enable strict TypeScript settings.
- Use a centralized exception filter only where it provides consistent behavior across the application.
- Return predictable error structures.
- Distinguish validation errors, missing resources, conflicts, and unexpected server failures.
- Do not catch exceptions only to suppress them.
- Log unexpected failures without exposing sensitive information to clients.
- Avoid leaking SQL queries, environment variables, credentials, or stack traces in production responses.

## 8. WebSocket and active-tab counting

The assessment requires a real-time count of active application tabs across browsers.

Implement this with a NestJS WebSocket Gateway using Socket.IO.

Define the counter semantics explicitly:
- One connected browser tab represents one active connection.
- A newly connected tab updates the count.
- A disconnected tab is removed from the count.
- Reconnection must not leave duplicate active sessions.
- Repeated connection events must not increment the count multiple times.
- The server is authoritative for the displayed count.
- The current count should be emitted to newly connected clients and broadcast when it changes.

Implementation requirements:
- Encapsulate connection tracking in a dedicated service.
- Use the Socket.IO lifecycle events appropriately.
- Handle disconnects and transient network failures.
- Configure CORS and allowed origins explicitly.
- Validate the WebSocket configuration and message contracts.
- Clean up session tracking reliably.
- Do not assume that a socket connection identifies an authenticated human user.
- Do not trust a client-supplied counter value.

For a single backend instance, an in-memory set of active socket connections can be sufficient, provided connection lifecycle handling is correct.

If the application runs multiple backend instances, an in-memory counter alone is not sufficient. Design a clear extension path using a shared adapter or centralized presence store, such as Redis, and define how counts are aggregated.

Do not add Redis or distributed coordination to the initial implementation unless deployment or testing requirements justify it.

## 9. Security and configuration

- Keep secrets outside source control.
- Load configuration through environment variables and validate required values at startup.
- Provide a safe .env.example.
- Configure CORS for the intended frontend origins.
- Apply request validation and sensible payload limits.
- Avoid unsafe dynamic SQL and unvalidated query construction.
- Use parameterized ORM operations.
- Configure production logging without exposing sensitive payloads.
- Add rate limiting where it provides meaningful protection, especially for publicly exposed endpoints.
- Use authentication and authorization only as required by the actual application scope; do not invent a login system merely because JWT appears in the broader assessment checklist.

## 10. Event-driven architecture

Keep domain logic separate from transport concerns.

Where there is a genuine need for decoupled reactions to business operations, define explicit domain events, such as an order being deleted, and separate event handling from the original use case.

For this assessment:
- Prefer direct service calls for simple synchronous workflows.
- Introduce NestJS events or another event mechanism only where it provides a clear benefit.
- Do not publish fake asynchronous events merely to claim EDA implementation.
- Do not introduce Kafka, RabbitMQ, or a microservice broker without a demonstrated requirement.
- If an operation becomes asynchronous, define delivery guarantees, failure handling, and observability.

## 11. Scalability and Middle+ engineering quality

The task mentions one million messages and 100,000 users within 24 hours. Treat this as a scalability consideration, not proof that the initial application needs a distributed architecture.

Prioritize:
- Efficient database queries and indexes.
- Pagination for potentially large collections.
- Filtering and aggregation at the database layer.
- Avoiding unnecessary database round trips.
- Stateless HTTP request handling where practical.
- Correct WebSocket lifecycle management.
- Structured logging and health checks.
- Clear boundaries between domain logic, persistence, and transport.
- An architecture that can scale horizontally when necessary.

Do not claim that the application supports the stated scale without load tests and a documented deployment configuration.

Do not split the project into microservices solely to demonstrate Middle+ knowledge. A well-structured modular monolith is the default. Extract services when independent scaling, deployment, ownership, or failure isolation provides a measurable benefit.

## 12. Testing

Write unit tests for:
- Order calculations and business rules.
- Product filtering and validation.
- Deletion behavior.
- Error handling.
- Session-counting logic and connection lifecycle edge cases.

Write integration tests for:
- REST endpoints and response contracts.
- Database persistence and relationships.
- Transactional behavior.
- Filtering and relational queries.
- WebSocket connection, disconnection, and count broadcasts.

Use an isolated test database or a controlled test environment. Do not allow tests to modify production data.

Test edge cases, including empty collections, missing orders, orders without products, invalid identifiers, repeated disconnects, and failed database operations.

Use end-to-end tests for critical workflows when practical.

Do not claim test coverage or successful execution without actually running the relevant commands.

## 13. Docker, migrations, and deployment

Provide a Docker-based environment that can run the application and its required infrastructure.

- Use Docker Compose for local development where appropriate.
- Configure the database through environment variables.
- Add health checks and explicit service dependencies where useful.
- Ensure application startup does not race with database readiness.
- Run migrations through a deliberate deployment or startup procedure.
- Do not run destructive database initialization in production.
- Use production build steps and avoid shipping unnecessary development dependencies.
- Handle graceful application shutdown and database connection cleanup.
- Provide a health endpoint suitable for container health checks.
- Document ports, environment variables, database initialization, migration commands, and startup procedures.

Verify that a clean environment can be started by following the README.

## 14. Git and documentation

- Make small, logically grouped commits.
- Use meaningful commit messages.
- Never commit secrets, generated build artifacts, or node_modules.
- Document the architecture, domain model, API endpoints, environment variables, database setup, migrations, tests, and deployment.
- Provide the required MySQL Workbench-compatible schema or ER diagram.
- Keep documentation consistent with the actual implementation.
- Include example API requests and responses where useful.

## 15. Agent execution protocol

Before implementing a feature:
1. Inspect the existing code and dependencies.
2. Identify the domain requirements and relevant module boundaries.
3. Confirm API contracts and database assumptions.
4. State a concise implementation plan for non-trivial work.

During implementation:
1. Implement the smallest complete and maintainable solution.
2. Preserve data integrity and type safety.
3. Add tests for new business rules.
4. Run relevant checks and fix regressions.

After implementation:
1. Summarize changed files and design decisions.
2. Report actual test, build, and migration results.
3. Identify unresolved issues and assumptions.
4. Never claim successful deployment, load testing, or integration without evidence.

Do not silently invent business rules, change API contracts without coordinating with the frontend, or introduce infrastructure without a clear justification.