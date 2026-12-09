import { Prisma } from '@prisma/client';
import { PriceDto } from '../common/dto/common.dto';
import { ProductDto } from './dto/product-response.dto';

export interface ProductPriceRecord {
  value: Prisma.Decimal | number | string;
  symbol: string;
  isDefault: boolean;
}

export interface ProductWithRelations {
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
  prices: ProductPriceRecord[];
  order?: {
    id: number;
    title: string;
  };
}

export function sortPriceDtos(prices: PriceDto[]): PriceDto[] {
  return [...prices].sort((a, b) => {
    if (a.isDefault !== b.isDefault) {
      return a.isDefault ? 1 : -1;
    }
    if (a.symbol === 'USD' && b.symbol !== 'USD') return -1;
    if (b.symbol === 'USD' && a.symbol !== 'USD') return 1;
    return a.symbol.localeCompare(b.symbol);
  });
}

export function toRoundedNumber(
  value: Prisma.Decimal | number | string,
): number {
  return Number(new Prisma.Decimal(value).toFixed(2));
}

export function mapProductToDto(
  product: ProductWithRelations,
  fallbackOrderTitle?: string,
): ProductDto {
  const prices: PriceDto[] = sortPriceDtos(
    product.prices.map((price) => ({
      value: toRoundedNumber(price.value),
      symbol: price.symbol,
      isDefault: price.isDefault,
    })),
  );

  return {
    id: product.id,
    serialNumber: product.serialNumber,
    isNew: product.isNew,
    photo: product.photo,
    title: product.title,
    type: product.type,
    specification: product.specification,
    guarantee: {
      start: product.guaranteeStart.toISOString(),
      end: product.guaranteeEnd.toISOString(),
    },
    price: prices,
    orderId: product.orderId,
    orderTitle: product.order?.title ?? fallbackOrderTitle ?? '',
    date: product.date.toISOString(),
  };
}
