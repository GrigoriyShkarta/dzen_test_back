import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AnalyticsSummaryDto } from './dto/analytics-response.dto';

function toCents(raw: unknown): number {
  const num = Number(raw);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

function toMonthKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

interface MonthBucket {
  ordersCount: number;
  productsCount: number;
  usdCents: number;
  uahCents: number;
}

interface TypeBucket {
  count: number;
  usdCents: number;
  uahCents: number;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(now: Date = new Date()): Promise<AnalyticsSummaryDto> {
    const [orders, products] = await Promise.all([
      this.prisma.order.findMany({
        select: {
          id: true,
          date: true,
        },
        orderBy: { date: 'asc' },
      }),
      this.prisma.product.findMany({
        select: {
          orderId: true,
          type: true,
          isNew: true,
          guaranteeEnd: true,
          prices: {
            select: {
              symbol: true,
              value: true,
            },
          },
        },
      }),
    ]);

    const orderMonthById = new Map<number, string>();
    const monthBuckets = new Map<string, MonthBucket>();

    for (const order of orders) {
      const month = toMonthKey(order.date);
      orderMonthById.set(order.id, month);
      const bucket = monthBuckets.get(month) ?? {
        ordersCount: 0,
        productsCount: 0,
        usdCents: 0,
        uahCents: 0,
      };
      bucket.ordersCount += 1;
      monthBuckets.set(month, bucket);
    }

    const typeBuckets = new Map<string, TypeBucket>();
    let totalUsdCents = 0;
    let totalUahCents = 0;
    let newCount = 0;
    let usedCount = 0;
    let activeCount = 0;
    let expiredCount = 0;
    const nowTime = now.getTime();

    for (const product of products) {
      let productUsdCents = 0;
      let productUahCents = 0;

      for (const price of product.prices) {
        const symbol = price.symbol.toUpperCase();
        if (symbol === 'USD') {
          productUsdCents += toCents(price.value);
        } else if (symbol === 'UAH') {
          productUahCents += toCents(price.value);
        }
      }

      totalUsdCents += productUsdCents;
      totalUahCents += productUahCents;

      if (product.isNew) {
        newCount += 1;
      } else {
        usedCount += 1;
      }

      if (product.guaranteeEnd.getTime() >= nowTime) {
        activeCount += 1;
      } else {
        expiredCount += 1;
      }

      const typeBucket = typeBuckets.get(product.type) ?? {
        count: 0,
        usdCents: 0,
        uahCents: 0,
      };
      typeBucket.count += 1;
      typeBucket.usdCents += productUsdCents;
      typeBucket.uahCents += productUahCents;
      typeBuckets.set(product.type, typeBucket);

      const month = orderMonthById.get(product.orderId);
      if (month) {
        const monthBucket = monthBuckets.get(month);
        if (monthBucket) {
          monthBucket.productsCount += 1;
          monthBucket.usdCents += productUsdCents;
          monthBucket.uahCents += productUahCents;
        }
      }
    }

    const ordersByMonth = Array.from(monthBuckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, bucket]) => ({
        month,
        ordersCount: bucket.ordersCount,
        productsCount: bucket.productsCount,
        usd: fromCents(bucket.usdCents),
        uah: fromCents(bucket.uahCents),
      }));

    const productsByType = Array.from(typeBuckets.entries())
      .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .map(([type, bucket]) => ({
        type,
        count: bucket.count,
        usd: fromCents(bucket.usdCents),
        uah: fromCents(bucket.uahCents),
      }));

    return {
      ordersCount: orders.length,
      productsCount: products.length,
      totals: {
        usd: fromCents(totalUsdCents),
        uah: fromCents(totalUahCents),
      },
      ordersByMonth,
      productsByType,
      condition: {
        newCount,
        usedCount,
      },
      warranty: {
        activeCount,
        expiredCount,
      },
    };
  }
}
