import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { DeleteResultDto } from '../common/dto/common.dto';
import {
  CloudinaryService,
  MAX_PRODUCT_IMAGE_BYTES,
  type UploadedImageFile,
  type UploadedImageResult,
} from './cloudinary.service';
import { CreateProductDto } from './dto/create-product.dto';
import {
  ProductDto,
  ProductTypesResponseDto,
} from './dto/product-response.dto';
import { ProductsQueryDto } from './dto/products-query.dto';
import { ProductsService } from './products.service';

@ApiTags('Products')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'List products with optional type, specification, and search filters',
  })
  @ApiOkResponse({ type: [ProductDto] })
  async findAll(
    @Query() query: ProductsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProductDto[]> {
    const { items, total } = await this.productsService.findAllWithCount(query);
    res.setHeader('X-Total-Count', String(total));
    return items;
  }

  @Get('types')
  @ApiOperation({
    summary: 'List distinct product types and specifications for filters',
  })
  @ApiOkResponse({ type: ProductTypesResponseDto })
  getTypes(): Promise<ProductTypesResponseDto> {
    return this.productsService.getTypes();
  }

  @Post('upload-image')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PRODUCT_IMAGE_BYTES },
    }),
  )
  @ApiOperation({
    summary: 'Upload a product image (JPEG/PNG/WebP, max 5 MB) to Cloudinary',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
      required: ['file'],
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid image file or format' })
  uploadImage(
    @UploadedFile() file?: UploadedImageFile,
  ): Promise<UploadedImageResult> {
    return this.cloudinaryService.uploadProductImage(file);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a product attached to an existing order' })
  @ApiCreatedResponse({ type: ProductDto })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiNotFoundResponse({ description: 'Target order not found' })
  create(@Body() dto: CreateProductDto): Promise<ProductDto> {
    return this.productsService.create(dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a product by id' })
  @ApiParam({ name: 'id', type: Number })
  @ApiOkResponse({ type: DeleteResultDto })
  @ApiNotFoundResponse({ description: 'Product not found' })
  @ApiBadRequestResponse({ description: 'Invalid product identifier' })
  remove(@Param('id', ParseIntPipe) id: number): Promise<DeleteResultDto> {
    return this.productsService.remove(id);
  }
}
