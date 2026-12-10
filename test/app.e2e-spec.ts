import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import { io, Socket } from 'socket.io-client';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AnalyticsSummaryDto } from '../src/analytics/dto/analytics-response.dto';
import {
  AuthResponseDto,
  AuthUserDto,
} from '../src/auth/dto/auth-response.dto';
import { WarehouseDto } from '../src/warehouses/dto/warehouse-response.dto';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { securityHeadersMiddleware } from '../src/common/middleware/security-headers.middleware';
import { PrismaService } from '../src/database/prisma.service';
import {
  OrderDetailDto,
  OrderSummaryDto,
} from '../src/orders/dto/order-response.dto';
import {
  ProductDto,
  ProductTypesResponseDto,
} from '../src/products/dto/product-response.dto';

interface MemoryPrice {
  id: number;
  productId: number;
  value: Prisma.Decimal;
  symbol: string;
  isDefault: boolean;
}

interface MemoryProduct {
  id: number;
  serialNumber: string;
  isNew: boolean;
  photo: string | null;
  title: string;
  type: string;
  specification: string;
  guaranteeStart: Date;
  guaranteeEnd: Date;
  date: Date;
  orderId: number;
  prices: MemoryPrice[];
}

interface MemoryOrder {
  id: number;
  title: string;
  description: string | null;
  date: Date;
}

interface MemoryUser {
  id: number;
  email: string;
  name: string;
  role: string;
  passwordHash: string;
}

interface MemoryRefreshToken {
  id: number;
  tokenHash: string;
  userId: number;
  expiresAt: Date;
  revokedAt: Date | null;
}

function createInMemoryPrismaMock(): Partial<PrismaService> {
  let orders: MemoryOrder[] = [
    {
      id: 1,
      title: 'Order 1',
      description: 'desc',
      date: new Date('2017-06-29T12:09:33.000Z'),
    },
    {
      id: 2,
      title: 'Order 2',
      description: 'desc 2',
      date: new Date('2017-07-01T12:09:33.000Z'),
    },
  ];

  let products: MemoryProduct[] = [
    {
      id: 1,
      serialNumber: '1234',
      isNew: true,
      photo: null,
      title: 'Monitor Alpha',
      type: 'Monitors',
      specification: '27" IPS',
      guaranteeStart: new Date('2017-06-29T00:00:00.000Z'),
      guaranteeEnd: new Date('2025-06-29T00:00:00.000Z'),
      date: new Date('2017-06-29T12:09:33.000Z'),
      orderId: 1,
      prices: [
        {
          id: 1,
          productId: 1,
          value: new Prisma.Decimal('100.00'),
          symbol: 'USD',
          isDefault: false,
        },
        {
          id: 2,
          productId: 1,
          value: new Prisma.Decimal('2600.00'),
          symbol: 'UAH',
          isDefault: true,
        },
      ],
    },
    {
      id: 2,
      serialNumber: '5678',
      isNew: false,
      photo: null,
      title: 'Keyboard Beta',
      type: 'Keyboards',
      specification: 'Mechanical',
      guaranteeStart: new Date('2017-07-01T00:00:00.000Z'),
      guaranteeEnd: new Date('2024-07-01T00:00:00.000Z'),
      date: new Date('2017-07-01T12:09:33.000Z'),
      orderId: 2,
      prices: [
        {
          id: 3,
          productId: 2,
          value: new Prisma.Decimal('50.50'),
          symbol: 'USD',
          isDefault: false,
        },
        {
          id: 4,
          productId: 2,
          value: new Prisma.Decimal('1300.25'),
          symbol: 'UAH',
          isDefault: true,
        },
      ],
    },
  ];

  let nextOrderId = 3;
  let nextProductId = 3;
  let nextPriceId = 5;
  const users: MemoryUser[] = [];
  const refreshTokens: MemoryRefreshToken[] = [];
  let nextUserId = 1;
  let nextRefreshTokenId = 1;

  const client = {
    $queryRaw: jest.fn().mockResolvedValue([{ '1': 1 }]),
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    warehouse: {
      findMany: jest.fn(() =>
        Promise.resolve([
          {
            id: 1,
            name: 'Киев — Центральный хаб',
            city: 'Киев',
            address: 'пр. Степана Бандеры, 21',
            latitude: 50.4501,
            longitude: 30.5234,
            orders: orders.map((o) => ({
              id: o.id,
              products: products.filter((p) => p.orderId === o.id),
            })),
          },
        ]),
      ),
      findUnique: jest.fn(({ where }: { where: { id: number } }) =>
        Promise.resolve(where.id === 1 ? { id: 1 } : null),
      ),
    },
    user: {
      findUnique: jest.fn(
        ({ where }: { where: { id?: number; email?: string } }) => {
          const found = users.find(
            (u) =>
              (where.id !== undefined && u.id === where.id) ||
              (where.email !== undefined && u.email === where.email),
          );
          return Promise.resolve(found ?? null);
        },
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: {
            email: string;
            name: string;
            passwordHash: string;
            role?: string;
          };
        }) => {
          const created: MemoryUser = {
            id: nextUserId++,
            email: data.email,
            name: data.name,
            role: data.role ?? 'USER',
            passwordHash: data.passwordHash,
          };
          users.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: number };
          data: { name?: string; email?: string; passwordHash?: string };
        }) => {
          const existing = users.find((u) => u.id === where.id);
          if (!existing) {
            return Promise.reject(new Error('User not found'));
          }
          if (data.name !== undefined) existing.name = data.name;
          if (data.email !== undefined) existing.email = data.email;
          if (data.passwordHash !== undefined) {
            existing.passwordHash = data.passwordHash;
          }
          return Promise.resolve(existing);
        },
      ),
    },
    refreshToken: {
      create: jest.fn(
        ({
          data,
        }: {
          data: { tokenHash: string; userId: number; expiresAt: Date };
        }) => {
          const record: MemoryRefreshToken = {
            id: nextRefreshTokenId++,
            tokenHash: data.tokenHash,
            userId: data.userId,
            expiresAt: data.expiresAt,
            revokedAt: null,
          };
          refreshTokens.push(record);
          return Promise.resolve(record);
        },
      ),
      findUnique: jest.fn(({ where }: { where: { tokenHash: string } }) => {
        const found = refreshTokens.find(
          (t) => t.tokenHash === where.tokenHash,
        );
        if (!found) return Promise.resolve(null);
        const user = users.find((u) => u.id === found.userId);
        return Promise.resolve({ ...found, user });
      }),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: {
            id?: number;
            userId?: number;
            tokenHash?: string;
            revokedAt?: null;
          };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const token of refreshTokens) {
            const idMatch = where.id === undefined || token.id === where.id;
            const userIdMatch =
              where.userId === undefined || token.userId === where.userId;
            const hashMatch =
              where.tokenHash === undefined ||
              token.tokenHash === where.tokenHash;
            const revokedMatch =
              where.revokedAt === undefined ||
              token.revokedAt === where.revokedAt;

            if (idMatch && userIdMatch && hashMatch && revokedMatch) {
              token.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return Promise.resolve({ count });
        },
      ),
      deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
    },
    order: {
      findMany: jest.fn((args?: { skip?: number; take?: number }) => {
        let sorted = [...orders].sort(
          (a, b) => b.date.getTime() - a.date.getTime(),
        );
        if (args?.skip !== undefined) {
          sorted = sorted.slice(args.skip);
        }
        if (args?.take !== undefined) {
          sorted = sorted.slice(0, args.take);
        }
        return Promise.resolve(
          sorted.map((o) => ({
            ...o,
            products: products.filter((p) => p.orderId === o.id),
          })),
        );
      }),
      count: jest.fn(() => Promise.resolve(orders.length)),
      findUnique: jest.fn(({ where }: { where: { id: number } }) => {
        const found = orders.find((o) => o.id === where.id);
        if (!found) return Promise.resolve(null);
        return Promise.resolve({
          ...found,
          products: products.filter((p) => p.orderId === found.id),
        });
      }),
      create: jest.fn(
        ({
          data,
        }: {
          data: { title: string; description: string | null; date: Date };
        }) => {
          const created: MemoryOrder = {
            id: nextOrderId++,
            title: data.title,
            description: data.description,
            date: data.date,
          };
          orders.push(created);
          return Promise.resolve(created);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: number } }) => {
        const deleted = orders.find((o) => o.id === where.id);
        orders = orders.filter((o) => o.id !== where.id);
        products = products.filter((p) => p.orderId !== where.id);
        return Promise.resolve(deleted);
      }),
    },
    product: {
      findMany: jest.fn(
        (args?: {
          where?: {
            type?: string;
            specification?: string;
          };
          distinct?: string[];
        }) => {
          if (args?.distinct?.includes('type')) {
            const types = Array.from(
              new Set(products.map((p) => p.type)),
            ).sort();
            return Promise.resolve(types.map((type) => ({ type })));
          }
          if (args?.distinct?.includes('specification')) {
            const specs = Array.from(
              new Set(products.map((p) => p.specification)),
            ).sort();
            return Promise.resolve(
              specs.map((specification) => ({ specification })),
            );
          }

          let filtered = [...products];
          if (args?.where?.type) {
            filtered = filtered.filter((p) => p.type === args.where?.type);
          }
          if (args?.where?.specification) {
            filtered = filtered.filter(
              (p) => p.specification === args.where?.specification,
            );
          }

          return Promise.resolve(
            filtered.map((p) => {
              const parent = orders.find((o) => o.id === p.orderId);
              return {
                ...p,
                order: parent
                  ? { id: parent.id, title: parent.title }
                  : { id: p.orderId, title: '' },
              };
            }),
          );
        },
      ),
      count: jest.fn(
        (args?: { where?: { type?: string; specification?: string } }) => {
          let filtered = [...products];
          if (args?.where?.type) {
            filtered = filtered.filter((p) => p.type === args.where?.type);
          }
          if (args?.where?.specification) {
            filtered = filtered.filter(
              (p) => p.specification === args.where?.specification,
            );
          }
          return Promise.resolve(filtered.length);
        },
      ),
      findUnique: jest.fn(({ where }: { where: { id: number } }) => {
        return Promise.resolve(products.find((p) => p.id === where.id) ?? null);
      }),
      create: jest.fn(
        ({
          data,
        }: {
          data: {
            title: string;
            serialNumber: string;
            type: string;
            specification: string;
            isNew: boolean;
            photo: string | null;
            orderId: number;
            guaranteeStart: Date;
            guaranteeEnd: Date;
            date: Date;
            prices: {
              create: Array<{
                value: string;
                symbol: string;
                isDefault: boolean;
              }>;
            };
          };
        }) => {
          const productId = nextProductId++;
          const created: MemoryProduct = {
            id: productId,
            title: data.title,
            serialNumber: data.serialNumber,
            type: data.type,
            specification: data.specification,
            isNew: data.isNew,
            photo: data.photo,
            orderId: data.orderId,
            guaranteeStart: data.guaranteeStart,
            guaranteeEnd: data.guaranteeEnd,
            date: data.date,
            prices: data.prices.create.map((price) => ({
              id: nextPriceId++,
              productId,
              value: new Prisma.Decimal(price.value),
              symbol: price.symbol,
              isDefault: price.isDefault,
            })),
          };
          products.push(created);
          const parent = orders.find((o) => o.id === data.orderId);
          return Promise.resolve({
            ...created,
            order: parent ? { id: parent.id, title: parent.title } : undefined,
          });
        },
      ),
      delete: jest.fn(({ where }: { where: { id: number } }) => {
        const deleted = products.find((p) => p.id === where.id);
        products = products.filter((p) => p.id !== where.id);
        return Promise.resolve(deleted);
      }),
    },
  };

  return {
    ...client,
    $transaction: jest.fn((callback: (tx: typeof client) => Promise<unknown>) =>
      callback(client),
    ),
  } as unknown as Partial<PrismaService>;
}

describe('Orders & Products API + Socket.IO (e2e)', () => {
  let app: INestApplication<App>;
  let baseUrl: string;
  let accessToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(createInMemoryPrismaMock())
      .compile();

    app = moduleFixture.createNestApplication();
    app.use(securityHeadersMiddleware);
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.listen(0);
    baseUrl = await app.getUrl();

    const registerRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'e2e@inventory.local',
        name: 'E2E User',
        password: 'StrongPassword123!',
      })
      .expect(201);

    const authBody = registerRes.body as AuthResponseDto;
    accessToken = authBody.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health returns database up status and security headers without auth', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe(
      'strict-origin-when-cross-origin',
    );
    expect(res.body).toEqual(
      expect.objectContaining({
        status: 'ok',
        database: 'up',
      }),
    );
  });

  it('rejects unauthenticated requests to protected endpoints with 401', async () => {
    await request(app.getHttpServer()).get('/api/orders').expect(401);
    await request(app.getHttpServer()).get('/api/products').expect(401);
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer())
      .post('/api/orders')
      .send({ title: 'Unauthorized Order' })
      .expect(401);
  });

  it('supports login, /auth/me, httpOnly refresh cookie rotation, and logout', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'e2e@inventory.local',
        password: 'StrongPassword123!',
      })
      .expect(200);

    const loginBody = loginRes.body as AuthResponseDto;
    expect(loginBody.accessToken).toBeTruthy();
    expect(loginBody.user.email).toBe('e2e@inventory.local');
    expect(loginRes.headers['cache-control']).toBe('no-store');

    const rawSetCookie = loginRes.headers['set-cookie'] as
      string | string[] | undefined;
    const cookies = Array.isArray(rawSetCookie)
      ? rawSetCookie
      : rawSetCookie
        ? [rawSetCookie]
        : [];
    const refreshCookie = cookies.find((c) => c.startsWith('refresh_token='));
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie).toContain('HttpOnly');

    const meRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginBody.accessToken}`)
      .expect(200);
    const meBody = meRes.body as AuthUserDto;
    expect(meBody.email).toBe('e2e@inventory.local');

    const cookiePair = (refreshCookie ?? '').split(';')[0];
    const refreshRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', cookiePair)
      .expect(200);

    const refreshedBody = refreshRes.body as AuthResponseDto;
    expect(refreshedBody.accessToken).toBeTruthy();
    const rotatedSetCookie = refreshRes.headers['set-cookie'] as
      string | string[] | undefined;
    const rotatedCookies = Array.isArray(rotatedSetCookie)
      ? rotatedSetCookie
      : rotatedSetCookie
        ? [rotatedSetCookie]
        : [];
    const rotatedCookie = rotatedCookies.find((c) =>
      c.startsWith('refresh_token='),
    );
    expect(rotatedCookie).toBeDefined();
    const rotatedPair = (rotatedCookie ?? '').split(';')[0];
    expect(rotatedPair).not.toBe(cookiePair);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', cookiePair)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', rotatedPair)
      .expect(200)
      .expect({ loggedOut: true });

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', rotatedPair)
      .expect(401);
  });

  it('PATCH /api/auth/me and PATCH /api/auth/password update profile and password', async () => {
    const firstUserRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'settings-user@inventory.local',
        name: 'Settings User',
        password: 'InitialPassword1!',
      })
      .expect(201);
    const firstAuth = firstUserRes.body as AuthResponseDto;

    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'taken@inventory.local',
        name: 'Taken User',
        password: 'InitialPassword1!',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${firstAuth.accessToken}`)
      .send({ email: 'taken@inventory.local' })
      .expect(409);

    const updatedRes = await request(app.getHttpServer())
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${firstAuth.accessToken}`)
      .send({
        name: 'Renamed Settings User',
        email: 'renamed@inventory.local',
      })
      .expect(200);
    const updatedAuth = updatedRes.body as AuthResponseDto;
    expect(updatedAuth.user).toEqual({
      id: firstAuth.user.id,
      name: 'Renamed Settings User',
      email: 'renamed@inventory.local',
      role: 'USER',
    });

    await request(app.getHttpServer())
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${updatedAuth.accessToken}`)
      .send({
        currentPassword: 'WrongPassword1!',
        newPassword: 'NewPassword123!',
      })
      .expect(400);

    const pwRes = await request(app.getHttpServer())
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${updatedAuth.accessToken}`)
      .send({
        currentPassword: 'InitialPassword1!',
        newPassword: 'NewPassword123!',
      })
      .expect(200);

    const pwAuth = pwRes.body as AuthResponseDto;
    expect(pwAuth.accessToken).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'renamed@inventory.local',
        password: 'NewPassword123!',
      })
      .expect(200);
  });

  it('POST /api/products rejects unsafe non-http(s) photo URLs', async () => {
    await request(app.getHttpServer())
      .post('/api/products')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Test Monitor',
        serialNumber: '99.111',
        type: 'Monitors',
        specification: '27" IPS',
        isNew: true,
        photo: 'javascript:alert(1)',
        orderId: 1,
        guaranteeStart: '2026-01-01T00:00:00.000Z',
        guaranteeEnd: '2028-01-01T00:00:00.000Z',
        prices: [
          { value: 100, symbol: 'USD', isDefault: false },
          { value: 4150, symbol: 'UAH', isDefault: true },
        ],
      })
      .expect(400);
  });

  it('GET /api/analytics/summary requires auth and returns aggregated metrics', async () => {
    await request(app.getHttpServer())
      .get('/api/analytics/summary')
      .expect(401);

    const res = await request(app.getHttpServer())
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const summary = res.body as AnalyticsSummaryDto;
    expect(summary.ordersCount).toBe(2);
    expect(summary.productsCount).toBe(2);
    expect(summary.totals).toEqual({
      usd: 150.5,
      uah: 3900.25,
    });
    expect(summary.productsByType).toHaveLength(2);
    expect(summary.ordersByMonth).toHaveLength(2);
  });

  it('GET /api/warehouses requires auth and returns warehouses with totals', async () => {
    await request(app.getHttpServer()).get('/api/warehouses').expect(401);

    const res = await request(app.getHttpServer())
      .get('/api/warehouses')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const warehouses = res.body as WarehouseDto[];
    expect(warehouses).toHaveLength(1);
    expect(warehouses[0]).toEqual(
      expect.objectContaining({
        id: 1,
        city: 'Киев',
        ordersCount: 2,
        productsCount: 2,
        totals: { usd: 150.5, uah: 3900.25 },
      }),
    );
  });

  it('GET /api/orders returns orders with counts and currency totals', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/orders')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.headers['x-total-count']).toBe('2');
    const orders = res.body as OrderSummaryDto[];
    expect(orders).toHaveLength(2);
    const order1 = orders.find((o) => o.id === 1);
    expect(order1).toEqual(
      expect.objectContaining({
        id: 1,
        title: 'Order 1',
        productsCount: 1,
        totals: [
          { value: 100, symbol: 'USD', isDefault: false },
          { value: 2600, symbol: 'UAH', isDefault: true },
        ],
      }),
    );
  });

  it('GET /api/orders/:id validates id and returns 404 when missing', async () => {
    await request(app.getHttpServer())
      .get('/api/orders/abc')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/orders/999')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);

    const res = await request(app.getHttpServer())
      .get('/api/orders/1')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const detail = res.body as OrderDetailDto;
    expect(detail.products).toHaveLength(1);
  });

  it('GET /api/products filters by type and returns product types', async () => {
    const typesRes = await request(app.getHttpServer())
      .get('/api/products/types')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const typesBody = typesRes.body as ProductTypesResponseDto;
    expect(typesBody.types).toEqual(['Keyboards', 'Monitors']);

    const filteredRes = await request(app.getHttpServer())
      .get('/api/products?type=Monitors')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const filtered = filteredRes.body as ProductDto[];
    expect(filtered).toHaveLength(1);
    expect(filtered[0].title).toBe('Monitor Alpha');
  });

  it('POST /api/orders and DELETE /api/orders/:id manage lifecycle', async () => {
    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: '' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'Order without warehouse' })
      .expect(400);

    const createdRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Order 3',
        description: 'Created in test',
        warehouseId: 1,
      })
      .expect(201);

    const created = createdRes.body as OrderSummaryDto;
    expect(created.title).toBe('Order 3');

    await request(app.getHttpServer())
      .delete(`/api/orders/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200)
      .expect({ deleted: true, id: created.id });

    await request(app.getHttpServer())
      .get(`/api/orders/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
  });

  it('rejects Socket.IO connections with an invalid JWT token', async () => {
    const unauthorizedClient = io(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      auth: { token: 'invalid.jwt.token' },
    });

    const errorMessage = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(
          new Error('Expected Socket.IO connection to fail with auth error'),
        );
      }, 3000);

      unauthorizedClient.on('connect', () => {
        clearTimeout(timeout);
        reject(new Error('Socket with invalid token should not connect'));
      });

      unauthorizedClient.on('connect_error', (err: Error) => {
        clearTimeout(timeout);
        resolve(err.message);
      });
    });

    expect(errorMessage).toBe('Unauthorized');
    unauthorizedClient.disconnect();
  });

  it('allows anonymous Socket.IO presence for activeSessions and upgrades via auth:refresh without reconnect', async () => {
    const anonClient = io(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
    });

    const initialCount = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timed out waiting for anonymous activeSessions'));
      }, 3000);

      anonClient.once('activeSessions', (payload: { count: number }) => {
        clearTimeout(timeout);
        resolve(payload.count);
      });
    });

    expect(initialCount).toBeGreaterThanOrEqual(1);

    const refreshAck = await new Promise<{ ok: boolean }>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timed out waiting for auth:refresh ack'));
      }, 3000);
      anonClient.emit(
        'auth:refresh',
        { token: accessToken },
        (ack: { ok: boolean }) => {
          clearTimeout(timeout);
          resolve(ack);
        },
      );
    });

    expect(refreshAck).toEqual({ ok: true });
    anonClient.disconnect();
  });

  it('broadcasts activeSessions count via Socket.IO across connections', async () => {
    const waitForCount = (socket: Socket, expected: number): Promise<number> =>
      new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error(`Timed out waiting for activeSessions=${expected}`));
        }, 4000);

        const handler = (payload: { count: number }) => {
          if (payload.count === expected) {
            clearTimeout(timeout);
            socket.off('activeSessions', handler);
            resolve(payload.count);
          }
        };

        socket.on('activeSessions', handler);
      });

    const client1 = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: accessToken },
    });
    await waitForCount(client1, 1);

    const client2 = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: accessToken },
    });
    const countOnClient1 = waitForCount(client1, 2);
    const countOnClient2 = waitForCount(client2, 2);
    await Promise.all([countOnClient1, countOnClient2]);

    const afterDisconnect = waitForCount(client1, 1);
    client2.disconnect();
    await afterDisconnect;

    client1.disconnect();
  });

  it('broadcasts inventoryChanged via Socket.IO when orders are created and deleted', async () => {
    const events: Array<{ entity: string; action: string; orderId: number }> =
      [];
    const client = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: accessToken },
    });

    await new Promise<void>((resolve) => {
      client.on('connect', () => resolve());
    });

    client.on(
      'inventoryChanged',
      (payload: { entity: string; action: string; orderId: number }) => {
        events.push(payload);
      },
    );

    const createdRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'EDA Order', warehouseId: 1 })
      .expect(201);

    const created = createdRes.body as OrderSummaryDto;

    await request(app.getHttpServer())
      .delete(`/api/orders/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entity: 'order',
          action: 'created',
          orderId: created.id,
        }),
        expect.objectContaining({
          entity: 'order',
          action: 'deleted',
          orderId: created.id,
        }),
      ]),
    );

    client.disconnect();
  });

  it('POST /api/graphql rejects unauthenticated requests and serves analyticsSummary & warehouses with JWT', async () => {
    const query = `
      query TestInventoryGraphQL {
        analyticsSummary {
          ordersCount
          productsCount
          totals {
            usd
            uah
          }
        }
        warehouses {
          id
          name
          city
          ordersCount
          productsCount
        }
      }
    `;

    const unauthRes = await request(app.getHttpServer())
      .post('/api/graphql')
      .send({ query })
      .expect(200);

    const unauthBody = unauthRes.body as {
      errors?: Array<{
        message: string;
        extensions?: { originalError?: { statusCode?: number } };
      }>;
    };
    expect(unauthBody.errors).toBeDefined();
    expect(unauthBody.errors?.[0]?.message).toContain(
      'Authentication required',
    );

    const authRes = await request(app.getHttpServer())
      .post('/api/graphql')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ query })
      .expect(200);

    const authBody = authRes.body as {
      errors?: unknown[];
      data?: {
        analyticsSummary: {
          ordersCount: number;
          productsCount: number;
          totals: { usd: number; uah: number };
        };
        warehouses: Array<{
          id: number;
          name: string;
          city: string;
          ordersCount: number;
          productsCount: number;
        }>;
      };
    };

    expect(authBody.errors).toBeUndefined();
    expect(authBody.data?.analyticsSummary.ordersCount).toBeGreaterThanOrEqual(
      1,
    );
    expect(authBody.data?.warehouses).toHaveLength(1);
    expect(authBody.data?.warehouses[0]?.city).toBe('Киев');
  });
});
