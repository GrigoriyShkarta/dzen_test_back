import { ApiProperty } from '@nestjs/swagger';

export class PriceDto {
  @ApiProperty({ example: 2500.5 })
  value!: number;

  @ApiProperty({ example: 'USD' })
  symbol!: string;

  @ApiProperty({ example: false })
  isDefault!: boolean;
}

export class GuaranteeDto {
  @ApiProperty({ example: '2017-04-06T00:00:00.000Z' })
  start!: string;

  @ApiProperty({ example: '2025-08-06T00:00:00.000Z' })
  end!: string;
}

export class DeleteResultDto {
  @ApiProperty({ example: true })
  deleted!: boolean;

  @ApiProperty({ example: 1 })
  id!: number;
}
