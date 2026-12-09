import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GuaranteeDto, PriceDto } from '../../common/dto/common.dto';

export class ProductDto {
  @ApiProperty({ example: 1 })
  id!: number;

  @ApiProperty({ example: '12.3456789' })
  serialNumber!: string;

  @ApiProperty({ example: true })
  isNew!: boolean;

  @ApiPropertyOptional({ example: null, nullable: true })
  photo!: string | null;

  @ApiProperty({ example: 'Gigabyte Technology X58-USB3' })
  title!: string;

  @ApiProperty({ example: 'Monitors' })
  type!: string;

  @ApiProperty({ example: '27" 4K UHD IPS' })
  specification!: string;

  @ApiProperty({ type: GuaranteeDto })
  guarantee!: GuaranteeDto;

  @ApiProperty({ type: [PriceDto] })
  price!: PriceDto[];

  @ApiProperty({ example: 1 })
  orderId!: number;

  @ApiProperty({ example: 'Order 1' })
  orderTitle!: string;

  @ApiProperty({ example: '2017-06-29T12:09:33.000Z' })
  date!: string;
}

export class ProductTypesResponseDto {
  @ApiProperty({ type: [String], example: ['Keyboards', 'Monitors'] })
  types!: string[];

  @ApiProperty({
    type: [String],
    example: ['27" 4K UHD IPS', 'Socket 1366, ATX'],
  })
  specifications!: string[];
}
