import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { InventoryEventNames } from '../common/events/inventory.events';
import { PrismaService } from '../database/prisma.service';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  let service: ProductsService;
  let eventEmitterMock: { emit: jest.Mock };
  let prismaMock: {
    product: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      delete: jest.Mock;
    };
    order: {
      findUnique: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    prismaMock = {
      product: {
        findMany: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
      order: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn((callback: (tx: typeof prismaMock) => unknown) =>
        Promise.resolve(callback(prismaMock)),
      ),
    };

    eventEmitterMock = {
      emit: jest.fn(),
    };

    service = new ProductsService(
      prismaMock as unknown as PrismaService,
      eventEmitterMock as unknown as EventEmitter2,
    );
  });

  describe('findAll', () => {
    it('passes type, specification, and search filters to Prisma', async () => {
      prismaMock.product.findMany.mockResolvedValue([
        {
          id: 1,
          serialNumber: '1234',
          isNew: true,
          photo: null,
          title: 'Product 1',
          type: 'Monitors',
          specification: 'Specification 1',
          guaranteeStart: new Date('2017-06-29T00:00:00.000Z'),
          guaranteeEnd: new Date('2025-06-29T00:00:00.000Z'),
          date: new Date('2017-06-29T12:09:33.000Z'),
          orderId: 1,
          order: { id: 1, title: 'Order 1' },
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
      ]);

      const result = await service.findAll({
        type: 'Monitors',
        search: 'Product',
      });

      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            type: 'Monitors',
            OR: [
              { title: { contains: 'Product' } },
              { serialNumber: { contains: 'Product' } },
            ],
          },
        }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].orderTitle).toBe('Order 1');
    });

    it('passes skip and take to Prisma when pagination params are provided', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);

      await service.findAll({ page: 3, limit: 10 });

      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 10,
        }),
      );
    });
  });

  describe('getTypes', () => {
    it('returns distinct types and specifications', async () => {
      prismaMock.product.findMany
        .mockResolvedValueOnce([{ type: 'Keyboards' }, { type: 'Monitors' }])
        .mockResolvedValueOnce([{ specification: '4K' }]);

      const result = await service.getTypes();
      expect(result).toEqual({
        types: ['Keyboards', 'Monitors'],
        specifications: ['4K'],
      });
    });
  });

  describe('create', () => {
    it('rejects guarantee end date earlier than start date', async () => {
      await expect(
        service.create({
          title: 'Monitor',
          serialNumber: '123',
          type: 'Monitors',
          specification: '27"',
          isNew: true,
          orderId: 1,
          guaranteeStart: '2025-01-01T00:00:00.000Z',
          guaranteeEnd: '2024-01-01T00:00:00.000Z',
          prices: [{ value: 100, symbol: 'USD', isDefault: false }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when target order does not exist', async () => {
      prismaMock.order.findUnique.mockResolvedValue(null);

      await expect(
        service.create({
          title: 'Monitor',
          serialNumber: '123',
          type: 'Monitors',
          specification: '27"',
          isNew: true,
          orderId: 999,
          guaranteeStart: '2024-01-01T00:00:00.000Z',
          guaranteeEnd: '2025-01-01T00:00:00.000Z',
          prices: [{ value: 100, symbol: 'USD', isDefault: false }],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('deletes existing product and emits PRODUCT_DELETED event', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: 10, orderId: 2 });
      prismaMock.product.delete.mockResolvedValue({ id: 10 });

      const result = await service.remove(10);

      expect(result).toEqual({ deleted: true, id: 10 });
      expect(eventEmitterMock.emit).toHaveBeenCalledWith(
        InventoryEventNames.PRODUCT_DELETED,
        { productId: 10, orderId: 2 },
      );
    });

    it('throws NotFoundException for missing product', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null);

      await expect(service.remove(77)).rejects.toThrow(NotFoundException);
      expect(eventEmitterMock.emit).not.toHaveBeenCalled();
    });
  });
});
