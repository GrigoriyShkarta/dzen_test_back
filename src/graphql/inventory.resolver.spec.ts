import { AnalyticsService } from '../analytics/analytics.service';
import { OrdersService } from '../orders/orders.service';
import { ProductsService } from '../products/products.service';
import { WarehousesService } from '../warehouses/warehouses.service';
import { InventoryResolver } from './inventory.resolver';

describe('InventoryResolver', () => {
  const getSummaryMock = jest.fn();
  const findAllWarehousesMock = jest.fn();
  const findAllOrdersMock = jest.fn();
  const findAllProductsMock = jest.fn();

  const analyticsService = {
    getSummary: getSummaryMock,
  } as unknown as AnalyticsService;
  const warehousesService = {
    findAll: findAllWarehousesMock,
  } as unknown as WarehousesService;
  const ordersService = {
    findAll: findAllOrdersMock,
  } as unknown as OrdersService;
  const productsService = {
    findAll: findAllProductsMock,
  } as unknown as ProductsService;

  let resolver: InventoryResolver;

  beforeEach(() => {
    jest.clearAllMocks();
    resolver = new InventoryResolver(
      analyticsService,
      warehousesService,
      ordersService,
      productsService,
    );
  });

  it('delegates analyticsSummary to AnalyticsService.getSummary', async () => {
    const summary = {
      ordersCount: 2,
      productsCount: 5,
      totals: { usd: 1000, uah: 40000 },
      ordersByMonth: [],
      productsByType: [],
      condition: { newCount: 3, usedCount: 2 },
      warranty: { activeCount: 4, expiredCount: 1 },
    };
    getSummaryMock.mockResolvedValue(summary);

    await expect(resolver.analyticsSummary()).resolves.toEqual(summary);
    expect(getSummaryMock).toHaveBeenCalledTimes(1);
  });

  it('delegates warehouses to WarehousesService.findAll', async () => {
    const warehouses = [
      {
        id: 1,
        name: 'Kyiv Hub',
        city: 'Kyiv',
        address: 'Main st 1',
        latitude: 50.45,
        longitude: 30.52,
        ordersCount: 1,
        productsCount: 2,
        totals: { usd: 500, uah: 20000 },
      },
    ];
    findAllWarehousesMock.mockResolvedValue(warehouses);

    await expect(resolver.warehouses()).resolves.toEqual(warehouses);
    expect(findAllWarehousesMock).toHaveBeenCalledTimes(1);
  });

  it('delegates orders and products queries with filter arguments', async () => {
    findAllOrdersMock.mockResolvedValue([]);
    findAllProductsMock.mockResolvedValue([]);

    await resolver.orders('Order 1');
    await resolver.products('Monitors', '4K', 'Dell');

    expect(findAllOrdersMock).toHaveBeenCalledWith({ search: 'Order 1' });
    expect(findAllProductsMock).toHaveBeenCalledWith({
      type: 'Monitors',
      specification: '4K',
      search: 'Dell',
    });
  });
});
