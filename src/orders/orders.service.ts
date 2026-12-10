import { Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { DeleteResultDto, PriceDto } from '../common/dto/common.dto';
import {
  InventoryEventNames,
  OrderCreatedEvent,
  OrderDeletedEvent,
} from '../common/events/inventory.events';
import { PrismaService } from '../database/prisma.service';
import {
  mapProductToDto,
  ProductPriceRecord,
  sortPriceDtos,
} from '../products/product.mapper';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderDetailDto, OrderSummaryDto } from './dto/order-response.dto';
import { OrdersQueryDto } from './dto/orders-query.dto';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  calculateTotals(
    products: Array<{ prices: ProductPriceRecord[] }>,
  ): PriceDto[] {
    const totalsBySymbol = new Map<
      string,
      { total: Prisma.Decimal; isDefault: boolean }
    >();

    for (const product of products) {
      for (const price of product.prices) {
        const amount = new Prisma.Decimal(price.value);
        const existing = totalsBySymbol.get(price.symbol);

        if (existing) {
          existing.total = existing.total.plus(amount);
          existing.isDefault = existing.isDefault || price.isDefault;
        } else {
          totalsBySymbol.set(price.symbol, {
            total: amount,
            isDefault: price.isDefault,
          });
        }
      }
    }

    const result: PriceDto[] = Array.from(totalsBySymbol.entries()).map(
      ([symbol, entry]) => ({
        value: Number(entry.total.toFixed(2)),
        symbol,
        isDefault: entry.isDefault,
      }),
    );

    return sortPriceDtos(result);
  }

  async findAllWithCount(
    query?: OrdersQueryDto,
  ): Promise<{ items: OrderSummaryDto[]; total: number }> {
    const search = query?.search?.trim();
    const where: Prisma.OrderWhereInput | undefined = search
      ? {
          OR: [
            { title: { contains: search } },
            { description: { contains: search } },
          ],
        }
      : undefined;

    const hasPagination =
      query?.page !== undefined || query?.limit !== undefined;
    const take = hasPagination ? (query?.limit ?? 20) : undefined;
    const skip = hasPagination
      ? ((query?.page ?? 1) - 1) * (take ?? 20)
      : undefined;

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        skip,
        take,
        include: {
          products: {
            include: {
              prices: true,
            },
          },
        },
        orderBy: {
          date: 'desc',
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    const items = orders.map((order) => ({
      id: order.id,
      title: order.title,
      description: order.description,
      date: order.date.toISOString(),
      productsCount: order.products.length,
      totals: this.calculateTotals(order.products),
    }));

    return { items, total };
  }

  async findAll(query?: OrdersQueryDto): Promise<OrderSummaryDto[]> {
    const { items } = await this.findAllWithCount(query);
    return items;
  }

  async findOne(id: number): Promise<OrderDetailDto> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        products: {
          include: {
            prices: true,
          },
          orderBy: {
            id: 'asc',
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order #${id} not found`);
    }

    return {
      id: order.id,
      title: order.title,
      description: order.description,
      date: order.date.toISOString(),
      productsCount: order.products.length,
      totals: this.calculateTotals(order.products),
      products: order.products.map((product) =>
        mapProductToDto(product, order.title),
      ),
    };
  }

  async create(dto: CreateOrderDto): Promise<OrderSummaryDto> {
    const warehouse = await this.prisma.warehouse.findUnique({
      where: { id: dto.warehouseId },
      select: { id: true },
    });
    if (!warehouse) {
      throw new NotFoundException(`Warehouse #${dto.warehouseId} not found`);
    }

    const order = await this.prisma.order.create({
      data: {
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        date: dto.date ? new Date(dto.date) : new Date(),
        warehouseId: dto.warehouseId,
      },
    });

    const createdEvent: OrderCreatedEvent = {
      orderId: order.id,
      title: order.title,
    };
    this.eventEmitter.emit(InventoryEventNames.ORDER_CREATED, createdEvent);

    return {
      id: order.id,
      title: order.title,
      description: order.description,
      date: order.date.toISOString(),
      productsCount: 0,
      totals: [],
    };
  }

  async remove(id: number): Promise<DeleteResultDto> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id },
        select: { id: true },
      });

      if (!existing) {
        throw new NotFoundException(`Order #${id} not found`);
      }

      await tx.order.delete({
        where: { id },
      });
    });

    const deletedEvent: OrderDeletedEvent = { orderId: id };
    this.eventEmitter.emit(InventoryEventNames.ORDER_DELETED, deletedEvent);

    return {
      deleted: true,
      id,
    };
  }
}
