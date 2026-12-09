import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { io, Socket } from 'socket.io-client';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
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

  const client = {
    $queryRaw: jest.fn().mockResolvedValue([{ '1': 1 }]),
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health returns database up status and security headers', async () => {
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

  it('POST /api/products rejects unsafe non-http(s) photo URLs', async () => {
    await request(app.getHttpServer())
      .post('/api/products')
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

  it('GET /api/orders returns orders with counts and currency totals', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/orders')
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
    await request(app.getHttpServer()).get('/api/orders/abc').expect(400);
    await request(app.getHttpServer()).get('/api/orders/999').expect(404);

    const res = await request(app.getHttpServer())
      .get('/api/orders/1')
      .expect(200);

    const detail = res.body as OrderDetailDto;
    expect(detail.products).toHaveLength(1);
  });

  it('GET /api/products filters by type and returns product types', async () => {
    const typesRes = await request(app.getHttpServer())
      .get('/api/products/types')
      .expect(200);

    const typesBody = typesRes.body as ProductTypesResponseDto;
    expect(typesBody.types).toEqual(['Keyboards', 'Monitors']);

    const filteredRes = await request(app.getHttpServer())
      .get('/api/products?type=Monitors')
      .expect(200);

    const filtered = filteredRes.body as ProductDto[];
    expect(filtered).toHaveLength(1);
    expect(filtered[0].title).toBe('Monitor Alpha');
  });

  it('POST /api/orders and DELETE /api/orders/:id manage lifecycle', async () => {
    await request(app.getHttpServer())
      .post('/api/orders')
      .send({ title: '' })
      .expect(400);

    const createdRes = await request(app.getHttpServer())
      .post('/api/orders')
      .send({ title: 'Order 3', description: 'Created in test' })
      .expect(201);

    const created = createdRes.body as OrderSummaryDto;
    expect(created.title).toBe('Order 3');

    await request(app.getHttpServer())
      .delete(`/api/orders/${created.id}`)
      .expect(200)
      .expect({ deleted: true, id: created.id });

    await request(app.getHttpServer())
      .get(`/api/orders/${created.id}`)
      .expect(404);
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

    const client1 = io(baseUrl, { transports: ['websocket'] });
    await waitForCount(client1, 1);

    const client2 = io(baseUrl, { transports: ['websocket'] });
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
    const client = io(baseUrl, { transports: ['websocket'] });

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
      .send({ title: 'EDA Order' })
      .expect(201);

    const created = createdRes.body as OrderSummaryDto;

    await request(app.getHttpServer())
      .delete(`/api/orders/${created.id}`)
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
});
