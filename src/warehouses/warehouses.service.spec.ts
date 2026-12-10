import { Prisma } from '@prisma/client';
import type { PrismaService } from '../database/prisma.service';
import { WarehousesService } from './warehouses.service';

describe('WarehousesService', () => {
  it('returns warehouses with aggregated ordersCount, productsCount, and currency totals', async () => {
    const prismaMock = {
      warehouse: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            name: 'Киев — Центральный хаб',
            city: 'Киев',
            address: 'пр. Степана Бандеры, 21',
            latitude: 50.4501,
            longitude: 30.5234,
            orders: [
              {
                id: 10,
                products: [
                  {
                    id: 100,
                    prices: [
                      { symbol: 'USD', value: new Prisma.Decimal('120.50') },
                      { symbol: 'UAH', value: new Prisma.Decimal('5000.25') },
                    ],
                  },
                ],
              },
              {
                id: 11,
                products: [
                  {
                    id: 101,
                    prices: [
                      { symbol: 'USD', value: new Prisma.Decimal('80.25') },
                      { symbol: 'UAH', value: new Prisma.Decimal('3300.00') },
                    ],
                  },
                ],
              },
            ],
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new WarehousesService(prismaMock);
    const result = await service.findAll();

    expect(result).toEqual([
      {
        id: 1,
        name: 'Киев — Центральный хаб',
        city: 'Киев',
        address: 'пр. Степана Бандеры, 21',
        latitude: 50.4501,
        longitude: 30.5234,
        ordersCount: 2,
        productsCount: 2,
        totals: {
          usd: 200.75,
          uah: 8300.25,
        },
      },
    ]);
  });
});
