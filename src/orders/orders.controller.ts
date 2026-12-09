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
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { DeleteResultDto } from '../common/dto/common.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderDetailDto, OrderSummaryDto } from './dto/order-response.dto';
import { OrdersQueryDto } from './dto/orders-query.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'List all orders with product counts and totals' })
  @ApiOkResponse({ type: [OrderSummaryDto] })
  async findAll(
    @Query() query: OrdersQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderSummaryDto[]> {
    const { items, total } = await this.ordersService.findAllWithCount(query);
    res.setHeader('X-Total-Count', String(total));
    return items;
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order details with its associated products' })
  @ApiParam({ name: 'id', type: Number })
  @ApiOkResponse({ type: OrderDetailDto })
  @ApiNotFoundResponse({ description: 'Order not found' })
  @ApiBadRequestResponse({ description: 'Invalid order identifier' })
  findOne(@Param('id', ParseIntPipe) id: number): Promise<OrderDetailDto> {
    return this.ordersService.findOne(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new order' })
  @ApiCreatedResponse({ type: OrderSummaryDto })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  create(@Body() dto: CreateOrderDto): Promise<OrderSummaryDto> {
    return this.ordersService.create(dto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete an order and cascade delete its products transactionally',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiOkResponse({ type: DeleteResultDto })
  @ApiNotFoundResponse({ description: 'Order not found' })
  @ApiBadRequestResponse({ description: 'Invalid order identifier' })
  remove(@Param('id', ParseIntPipe) id: number): Promise<DeleteResultDto> {
    return this.ordersService.remove(id);
  }
}
