import { ApiProperty } from '@nestjs/swagger';

export class AnalyticsTotalsDto {
  @ApiProperty({ example: 5800.85 })
  usd!: number;

  @ApiProperty({ example: 273850.75 })
  uah!: number;
}

export class OrdersByMonthItemDto {
  @ApiProperty({ example: '2017-04' })
  month!: string;

  @ApiProperty({ example: 2 })
  ordersCount!: number;

  @ApiProperty({ example: 4 })
  productsCount!: number;

  @ApiProperty({ example: 2500 })
  usd!: number;

  @ApiProperty({ example: 250000.5 })
  uah!: number;
}

export class ProductsByTypeItemDto {
  @ApiProperty({ example: 'Monitors' })
  type!: string;

  @ApiProperty({ example: 3 })
  count!: number;

  @ApiProperty({ example: 1750 })
  usd!: number;

  @ApiProperty({ example: 141700.25 })
  uah!: number;
}

export class ConditionBreakdownDto {
  @ApiProperty({ example: 5 })
  newCount!: number;

  @ApiProperty({ example: 3 })
  usedCount!: number;
}

export class WarrantyBreakdownDto {
  @ApiProperty({ example: 2 })
  activeCount!: number;

  @ApiProperty({ example: 6 })
  expiredCount!: number;
}

export class AnalyticsSummaryDto {
  @ApiProperty({ example: 4 })
  ordersCount!: number;

  @ApiProperty({ example: 8 })
  productsCount!: number;

  @ApiProperty({ type: AnalyticsTotalsDto })
  totals!: AnalyticsTotalsDto;

  @ApiProperty({ type: [OrdersByMonthItemDto] })
  ordersByMonth!: OrdersByMonthItemDto[];

  @ApiProperty({ type: [ProductsByTypeItemDto] })
  productsByType!: ProductsByTypeItemDto[];

  @ApiProperty({ type: ConditionBreakdownDto })
  condition!: ConditionBreakdownDto;

  @ApiProperty({ type: WarrantyBreakdownDto })
  warranty!: WarrantyBreakdownDto;
}
