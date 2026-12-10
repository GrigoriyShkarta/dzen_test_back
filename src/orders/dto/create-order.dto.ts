import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateOrderDto {
  @ApiProperty({
    example: 'Поставка мониторов Q4',
    maxLength: 255,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiPropertyOptional({
    example: 'Основная партия оборудования для офиса',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({
    example: '2026-12-08T12:00:00.000Z',
    description: 'ISO-8601 UTC date string; defaults to current timestamp',
  })
  @IsOptional()
  @IsDateString()
  date?: string;

  @ApiProperty({
    example: 1,
    description: 'Warehouse ID where this order is stored',
  })
  @IsInt()
  @Min(1)
  warehouseId!: number;
}
