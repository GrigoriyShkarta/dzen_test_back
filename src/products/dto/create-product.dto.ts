import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class CreateProductPriceDto {
  @ApiProperty({ example: 100 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  value!: number;

  @ApiProperty({ example: 'USD' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  symbol!: string;

  @ApiProperty({ example: false })
  @IsBoolean()
  isDefault!: boolean;
}

export class CreateProductDto {
  @ApiProperty({ example: 'Dell UltraSharp U2723QE' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiProperty({ example: '12.3456789' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  serialNumber!: string;

  @ApiProperty({ example: 'Monitors' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  type!: string;

  @ApiProperty({ example: '27" 4K UHD IPS' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  specification!: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  isNew!: boolean;

  @ApiPropertyOptional({
    example: 'https://example.com/monitor.png',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf(
    (_obj: CreateProductDto, value: unknown) =>
      value !== null && value !== undefined && value !== '',
  )
  @IsString()
  @MaxLength(500)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
  })
  photo?: string | null;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  orderId!: number;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  @IsDateString()
  guaranteeStart!: string;

  @ApiProperty({ example: '2029-01-01T00:00:00.000Z' })
  @IsDateString()
  guaranteeEnd!: string;

  @ApiPropertyOptional({ example: '2026-12-08T12:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  date?: string;

  @ApiProperty({ type: [CreateProductPriceDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateProductPriceDto)
  prices!: CreateProductPriceDto[];
}
