import { Prisma } from '@prisma/client';
import type { PrismaService } from '../database/prisma.service';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  it('aggregates orders, products, currency totals, types, condition, and warranty accurately', async () => {
    const prismaMock = {
      order: {
        findMany: jest.fn().mockResolvedValue([
          { id: 1, date: new Date('2026-01-10T10:00:00.000Z') },
          { id: 2, date: new Date('2026-01-20T10:00:00.000Z') },
          { id: 3, date: new Date('2026-02-05T10:00:00.000Z') },
        ]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            orderId: 1,
            type: 'Monitors',
            isNew: true,
            guaranteeEnd: new Date('2027-01-01T00:00:00.000Z'),
            prices: [
              { symbol: 'USD', value: new Prisma.Decimal('100.10') },
              { symbol: 'UAH', value: new Prisma.Decimal('4150.25') },
            ],
          },
          {
            orderId: 2,
            type: 'Monitors',
            isNew: false,
            guaranteeEnd: new Date('2025-01-01T00:00:00.000Z'),
            prices: [
              { symbol: 'USD', value: new Prisma.Decimal('200.20') },
              { symbol: 'UAH', value: new Prisma.Decimal('8300.50') },
            ],
          },
          {
            orderId: 3,
            type: 'Keyboards',
            isNew: true,
            guaranteeEnd: new Date('2028-06-01T00:00:00.000Z'),
            prices: [
              { symbol: 'USD', value: new Prisma.Decimal('50.00') },
              { symbol: 'UAH', value: new Prisma.Decimal('2075.00') },
            ],
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prismaMock);
    const summary = await service.getSummary(
      new Date('2026-06-01T00:00:00.000Z'),
    );

    expect(summary).toEqual({
      ordersCount: 3,
      productsCount: 3,
      totals: {
        usd: 350.3,
        uah: 14525.75,
      },
      ordersByMonth: [
        {
          month: '2026-01',
          ordersCount: 2,
          productsCount: 2,
          usd: 300.3,
          uah: 12450.75,
        },
        {
          month: '2026-02',
          ordersCount: 1,
          productsCount: 1,
          usd: 50,
          uah: 2075,
        },
      ],
      productsByType: [
        { type: 'Monitors', count: 2, usd: 300.3, uah: 12450.75 },
        { type: 'Keyboards', count: 1, usd: 50, uah: 2075 },
      ],
      condition: {
        newCount: 2,
        usedCount: 1,
      },
      warranty: {
        activeCount: 2,
        expiredCount: 1,
      },
    });
  });
});
