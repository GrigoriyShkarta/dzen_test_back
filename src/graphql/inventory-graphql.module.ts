import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { OrdersModule } from '../orders/orders.module';
import { ProductsModule } from '../products/products.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { InventoryResolver } from './inventory.resolver';

@Module({
  imports: [AnalyticsModule, WarehousesModule, OrdersModule, ProductsModule],
  providers: [InventoryResolver],
})
export class InventoryGraphqlModule {}
