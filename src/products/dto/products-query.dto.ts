import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ProductsQueryDto {
  @ApiPropertyOptional({
    description: 'Filter products by exact product type',
    example: 'Monitors',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;

  @ApiPropertyOptional({
    description: 'Filter products by exact specification',
    example: '27" 4K UHD IPS',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  specification?: string;

  @ApiPropertyOptional({
    description: 'Search products by title or serial number',
    example: 'Gigabyte',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    description: '1-based page number for optional DB pagination',
    example: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    description: 'Maximum items per page when pagination is enabled',
    example: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
