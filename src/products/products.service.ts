import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { DeleteResultDto } from '../common/dto/common.dto';
import {
  InventoryEventNames,
  ProductCreatedEvent,
  ProductDeletedEvent,
} from '../common/events/inventory.events';
import { PrismaService } from '../database/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import {
  ProductDto,
  ProductTypesResponseDto,
} from './dto/product-response.dto';
import { ProductsQueryDto } from './dto/products-query.dto';
import { mapProductToDto } from './product.mapper';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async findAllWithCount(
    query?: ProductsQueryDto,
  ): Promise<{ items: ProductDto[]; total: number }> {
    const type = query?.type?.trim();
    const specification = query?.specification?.trim();
    const search = query?.search?.trim();

    const where: Prisma.ProductWhereInput = {};
    if (type) {
      where.type = type;
    }
    if (specification) {
      where.specification = specification;
    }
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { serialNumber: { contains: search } },
      ];
    }

    const hasPagination =
      query?.page !== undefined || query?.limit !== undefined;
    const take = hasPagination ? (query?.limit ?? 20) : undefined;
    const skip = hasPagination
      ? ((query?.page ?? 1) - 1) * (take ?? 20)
      : undefined;

    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        include: {
          prices: true,
          order: {
            select: {
              id: true,
              title: true,
            },
          },
        },
        orderBy: {
          id: 'asc',
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: products.map((product) => mapProductToDto(product)),
      total,
    };
  }

  async findAll(query?: ProductsQueryDto): Promise<ProductDto[]> {
    const { items } = await this.findAllWithCount(query);
    return items;
  }

  async getTypes(): Promise<ProductTypesResponseDto> {
    const [typeRows, specificationRows] = await Promise.all([
      this.prisma.product.findMany({
        distinct: ['type'],
        select: { type: true },
        orderBy: { type: 'asc' },
      }),
      this.prisma.product.findMany({
        distinct: ['specification'],
        select: { specification: true },
        orderBy: { specification: 'asc' },
      }),
    ]);

    return {
      types: typeRows.map((row) => row.type),
      specifications: specificationRows.map((row) => row.specification),
    };
  }

  async create(dto: CreateProductDto): Promise<ProductDto> {
    const start = new Date(dto.guaranteeStart);
    const end = new Date(dto.guaranteeEnd);
    if (end.getTime() < start.getTime()) {
      throw new BadRequestException(
        'Guarantee end date cannot be earlier than start date',
      );
    }

    const seenSymbols = new Set<string>();
    for (const price of dto.prices) {
      const symbol = price.symbol.trim().toUpperCase();
      if (seenSymbols.has(symbol)) {
        throw new BadRequestException(
          `Duplicate currency symbol "${symbol}" in product prices`,
        );
      }
      seenSymbols.add(symbol);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: dto.orderId },
        select: { id: true, title: true },
      });

      if (!order) {
        throw new NotFoundException(`Order #${dto.orderId} not found`);
      }

      return tx.product.create({
        data: {
          title: dto.title.trim(),
          serialNumber: dto.serialNumber.trim(),
          type: dto.type.trim(),
          specification: dto.specification.trim(),
          isNew: dto.isNew,
          photo: dto.photo?.trim() || null,
          orderId: dto.orderId,
          guaranteeStart: start,
          guaranteeEnd: end,
          date: dto.date ? new Date(dto.date) : new Date(),
          prices: {
            create: dto.prices.map((price) => ({
              value: new Prisma.Decimal(price.value).toFixed(2),
              symbol: price.symbol.trim().toUpperCase(),
              isDefault: price.isDefault,
            })),
          },
        },
        include: {
          prices: true,
          order: {
            select: {
              id: true,
              title: true,
            },
          },
        },
      });
    });

    const createdEvent: ProductCreatedEvent = {
      productId: created.id,
      orderId: created.orderId,
    };
    this.eventEmitter.emit(InventoryEventNames.PRODUCT_CREATED, createdEvent);

    return mapProductToDto(created);
  }

  async remove(id: number): Promise<DeleteResultDto> {
    const existing = await this.prisma.$transaction(async (tx) => {
      const found = await tx.product.findUnique({
        where: { id },
        select: { id: true, orderId: true },
      });

      if (!found) {
        throw new NotFoundException(`Product #${id} not found`);
      }

      await tx.product.delete({
        where: { id },
      });

      return found;
    });

    const deletedEvent: ProductDeletedEvent = {
      productId: existing.id,
      orderId: existing.orderId,
    };
    this.eventEmitter.emit(InventoryEventNames.PRODUCT_DELETED, deletedEvent);

    return {
      deleted: true,
      id,
    };
  }
}
