import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PriceDto } from '../../common/dto/common.dto';
import { ProductDto } from '../../products/dto/product-response.dto';

export class OrderSummaryDto {
  @ApiProperty({ example: 1 })
  id!: number;

  @ApiProperty({ example: 'Order 1' })
  title!: string;

  @ApiPropertyOptional({ example: 'desc', nullable: true })
  description!: string | null;

  @ApiProperty({ example: '2017-06-29T12:09:33.000Z' })
  date!: string;

  @ApiProperty({ example: 2 })
  productsCount!: number;

  @ApiProperty({ type: [PriceDto] })
  totals!: PriceDto[];
}

export class OrderDetailDto extends OrderSummaryDto {
  @ApiProperty({ type: [ProductDto] })
  products!: ProductDto[];
}
