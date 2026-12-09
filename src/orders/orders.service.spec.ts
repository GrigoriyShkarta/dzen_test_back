import { NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { InventoryEventNames } from '../common/events/inventory.events';
import { PrismaService } from '../database/prisma.service';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  let service: OrdersService;
  let eventEmitterMock: { emit: jest.Mock };
  let prismaMock: {
    order: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    prismaMock = {
      order: {
        findMany: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn((callback: (tx: typeof prismaMock) => unknown) =>
        Promise.resolve(callback(prismaMock)),
      ),
    };

    eventEmitterMock = {
      emit: jest.fn(),
    };

    service = new OrdersService(
      prismaMock as unknown as PrismaService,
      eventEmitterMock as unknown as EventEmitter2,
    );
  });

  describe('calculateTotals', () => {
    it('aggregates prices with Decimal precision and avoids float drift', () => {
      const totals = service.calculateTotals([
        {
          prices: [
            {
              value: new Prisma.Decimal('2500.85'),
              symbol: 'USD',
              isDefault: false,
            },
            {
              value: new Prisma.Decimal('25.25'),
              symbol: 'UAH',
              isDefault: true,
            },
          ],
        },
        {
          prices: [
            {
              value: new Prisma.Decimal('50.15'),
              symbol: 'USD',
              isDefault: false,
            },
            {
              value: new Prisma.Decimal('25.00'),
              symbol: 'UAH',
              isDefault: true,
            },
          ],
        },
      ]);

      expect(totals).toEqual([
        { value: 2551, symbol: 'USD', isDefault: false },
        { value: 50.25, symbol: 'UAH', isDefault: true },
      ]);
    });

    it('returns an empty array for an order without products', () => {
      expect(service.calculateTotals([])).toEqual([]);
    });
  });

  describe('findAll', () => {
    it('maps orders with product counts and derived totals', async () => {
      prismaMock.order.findMany.mockResolvedValue([
        {
          id: 1,
          title: 'Order 1',
          description: 'desc',
          date: new Date('2017-06-29T12:09:33.000Z'),
          products: [
            {
              prices: [
                {
                  value: new Prisma.Decimal('100.00'),
                  symbol: 'USD',
                  isDefault: false,
                },
                {
                  value: new Prisma.Decimal('2600.00'),
                  symbol: 'UAH',
                  isDefault: true,
                },
              ],
            },
          ],
        },
      ]);

      const result = await service.findAll();
      expect(result).toEqual([
        {
          id: 1,
          title: 'Order 1',
          description: 'desc',
          date: '2017-06-29T12:09:33.000Z',
          productsCount: 1,
          totals: [
            { value: 100, symbol: 'USD', isDefault: false },
            { value: 2600, symbol: 'UAH', isDefault: true },
          ],
        },
      ]);
    });

    it('passes skip and take to Prisma when pagination params are provided', async () => {
      prismaMock.order.findMany.mockResolvedValue([]);

      await service.findAll({ page: 2, limit: 15 });

      expect(prismaMock.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 15,
          take: 15,
        }),
      );
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when order does not exist', async () => {
      prismaMock.order.findUnique.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('deletes existing order inside transaction and emits domain event', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ id: 5 });
      prismaMock.order.delete.mockResolvedValue({ id: 5 });

      const result = await service.remove(5);

      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
      expect(prismaMock.order.delete).toHaveBeenCalledWith({
        where: { id: 5 },
      });
      expect(eventEmitterMock.emit).toHaveBeenCalledWith(
        InventoryEventNames.ORDER_DELETED,
        { orderId: 5 },
      );
      expect(result).toEqual({ deleted: true, id: 5 });
    });

    it('throws NotFoundException when deleting missing order', async () => {
      prismaMock.order.findUnique.mockResolvedValue(null);

      await expect(service.remove(404)).rejects.toThrow(NotFoundException);
      expect(prismaMock.order.delete).not.toHaveBeenCalled();
      expect(eventEmitterMock.emit).not.toHaveBeenCalled();
    });
  });
});
