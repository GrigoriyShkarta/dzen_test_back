import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

@ObjectType('CurrencyTotals')
export class CurrencyTotalsModel {
  @Field(() => Float)
  usd!: number;

  @Field(() => Float)
  uah!: number;
}

@ObjectType('OrdersByMonth')
export class OrdersByMonthModel {
  @Field(() => String)
  month!: string;

  @Field(() => Int)
  ordersCount!: number;

  @Field(() => Int)
  productsCount!: number;

  @Field(() => Float)
  usd!: number;

  @Field(() => Float)
  uah!: number;
}

@ObjectType('ProductsByType')
export class ProductsByTypeModel {
  @Field(() => String)
  type!: string;

  @Field(() => Int)
  count!: number;

  @Field(() => Float)
  usd!: number;

  @Field(() => Float)
  uah!: number;
}

@ObjectType('ConditionSummary')
export class ConditionSummaryModel {
  @Field(() => Int)
  newCount!: number;

  @Field(() => Int)
  usedCount!: number;
}

@ObjectType('WarrantySummary')
export class WarrantySummaryModel {
  @Field(() => Int)
  activeCount!: number;

  @Field(() => Int)
  expiredCount!: number;
}

@ObjectType('AnalyticsSummary')
export class AnalyticsSummaryModel {
  @Field(() => Int)
  ordersCount!: number;

  @Field(() => Int)
  productsCount!: number;

  @Field(() => CurrencyTotalsModel)
  totals!: CurrencyTotalsModel;

  @Field(() => [OrdersByMonthModel])
  ordersByMonth!: OrdersByMonthModel[];

  @Field(() => [ProductsByTypeModel])
  productsByType!: ProductsByTypeModel[];

  @Field(() => ConditionSummaryModel)
  condition!: ConditionSummaryModel;

  @Field(() => WarrantySummaryModel)
  warranty!: WarrantySummaryModel;
}

@ObjectType('Warehouse')
export class WarehouseModel {
  @Field(() => Int)
  id!: number;

  @Field(() => String)
  name!: string;

  @Field(() => String)
  city!: string;

  @Field(() => String)
  address!: string;

  @Field(() => Float)
  latitude!: number;

  @Field(() => Float)
  longitude!: number;

  @Field(() => Int)
  ordersCount!: number;

  @Field(() => Int)
  productsCount!: number;

  @Field(() => CurrencyTotalsModel)
  totals!: CurrencyTotalsModel;
}

@ObjectType('Price')
export class PriceModel {
  @Field(() => Float)
  value!: number;

  @Field(() => String)
  symbol!: string;

  @Field(() => Boolean)
  isDefault!: boolean;
}

@ObjectType('OrderSummary')
export class OrderSummaryModel {
  @Field(() => Int)
  id!: number;

  @Field(() => String)
  title!: string;

  @Field(() => String)
  date!: string;

  @Field(() => String, { nullable: true })
  description!: string | null;

  @Field(() => Int)
  productsCount!: number;

  @Field(() => [PriceModel])
  totals!: PriceModel[];
}

@ObjectType('Guarantee')
export class GuaranteeModel {
  @Field(() => String)
  start!: string;

  @Field(() => String)
  end!: string;
}

@ObjectType('Product')
export class ProductModel {
  @Field(() => Int)
  id!: number;

  @Field(() => String)
  serialNumber!: string;

  @Field(() => Boolean)
  isNew!: boolean;

  @Field(() => String, { nullable: true })
  photo!: string | null;

  @Field(() => String)
  title!: string;

  @Field(() => String)
  type!: string;

  @Field(() => String)
  specification!: string;

  @Field(() => GuaranteeModel)
  guarantee!: GuaranteeModel;

  @Field(() => [PriceModel])
  price!: PriceModel[];

  @Field(() => Int)
  orderId!: number;

  @Field(() => String)
  orderTitle!: string;

  @Field(() => String)
  date!: string;
}
