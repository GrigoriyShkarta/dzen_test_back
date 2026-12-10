import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { WarehouseDto } from './dto/warehouse-response.dto';

function toCents(raw: unknown): number {
  const num = Number(raw);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

@Injectable()
export class WarehousesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<WarehouseDto[]> {
    const warehouses = await this.prisma.warehouse.findMany({
      orderBy: { id: 'asc' },
      include: {
        orders: {
          select: {
            id: true,
            products: {
              select: {
                id: true,
                prices: {
                  select: {
                    symbol: true,
                    value: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return warehouses.map((warehouse) => {
      let productsCount = 0;
      let usdCents = 0;
      let uahCents = 0;

      for (const order of warehouse.orders) {
        productsCount += order.products.length;
        for (const product of order.products) {
          for (const price of product.prices) {
            const symbol = price.symbol.toUpperCase();
            if (symbol === 'USD') {
              usdCents += toCents(price.value);
            } else if (symbol === 'UAH') {
              uahCents += toCents(price.value);
            }
          }
        }
      }

      return {
        id: warehouse.id,
        name: warehouse.name,
        city: warehouse.city,
        address: warehouse.address,
        latitude: warehouse.latitude,
        longitude: warehouse.longitude,
        ordersCount: warehouse.orders.length,
        productsCount,
        totals: {
          usd: fromCents(usdCents),
          uah: fromCents(uahCents),
        },
      };
    });
  }
}
