import { ApiProperty } from '@nestjs/swagger';

export class WarehouseTotalsDto {
  @ApiProperty({ example: 2500 })
  usd!: number;

  @ApiProperty({ example: 103750.5 })
  uah!: number;
}

export class WarehouseDto {
  @ApiProperty({ example: 1 })
  id!: number;

  @ApiProperty({ example: 'Киев — Центральный хаб' })
  name!: string;

  @ApiProperty({ example: 'Киев' })
  city!: string;

  @ApiProperty({ example: 'пр. Степана Бандеры, 21' })
  address!: string;

  @ApiProperty({ example: 50.4501 })
  latitude!: number;

  @ApiProperty({ example: 30.5234 })
  longitude!: number;

  @ApiProperty({ example: 12 })
  ordersCount!: number;

  @ApiProperty({ example: 24 })
  productsCount!: number;

  @ApiProperty({ type: WarehouseTotalsDto })
  totals!: WarehouseTotalsDto;
}
