import { Args, Query, Resolver } from '@nestjs/graphql';
import { AnalyticsService } from '../analytics/analytics.service';
import { OrdersService } from '../orders/orders.service';
import { ProductsService } from '../products/products.service';
import { WarehousesService } from '../warehouses/warehouses.service';
import {
  AnalyticsSummaryModel,
  OrderSummaryModel,
  ProductModel,
  WarehouseModel,
} from './models/inventory.models';

@Resolver()
export class InventoryResolver {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly warehousesService: WarehousesService,
    private readonly ordersService: OrdersService,
    private readonly productsService: ProductsService,
  ) {}

  @Query(() => AnalyticsSummaryModel, { name: 'analyticsSummary' })
  analyticsSummary(): Promise<AnalyticsSummaryModel> {
    return this.analyticsService.getSummary();
  }

  @Query(() => [WarehouseModel], { name: 'warehouses' })
  warehouses(): Promise<WarehouseModel[]> {
    return this.warehousesService.findAll();
  }

  @Query(() => [OrderSummaryModel], { name: 'orders' })
  orders(
    @Args('search', { type: () => String, nullable: true })
    search?: string,
  ): Promise<OrderSummaryModel[]> {
    return this.ordersService.findAll({ search });
  }

  @Query(() => [ProductModel], { name: 'products' })
  products(
    @Args('type', { type: () => String, nullable: true })
    type?: string,
    @Args('specification', { type: () => String, nullable: true })
    specification?: string,
    @Args('search', { type: () => String, nullable: true })
    search?: string,
  ): Promise<ProductModel[]> {
    return this.productsService.findAll({ type, specification, search });
  }
}
