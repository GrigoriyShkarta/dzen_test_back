import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { GraphQLModule } from '@nestjs/graphql';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AnalyticsModule } from './analytics/analytics.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RedisEventBridgeService } from './common/events/redis-event-bridge.service';
import { AppThrottlerGuard } from './common/guards/app-throttler.guard';
import { NodeEnvironment, validateEnv } from './config/env.validation';
import { PrismaModule } from './database/prisma.module';
import { InventoryGraphqlModule } from './graphql/inventory-graphql.module';
import { HealthModule } from './health/health.module';
import { OrdersModule } from './orders/orders.module';
import { ProductsModule } from './products/products.module';
import { SessionsModule } from './sessions/sessions.module';
import { WarehousesModule } from './warehouses/warehouses.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    EventEmitterModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 120,
      },
    ]),
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const nodeEnv =
          configService.get<NodeEnvironment>('NODE_ENV') ??
          NodeEnvironment.Development;
        const isDev = nodeEnv !== NodeEnvironment.Production;

        return {
          autoSchemaFile: true,
          path: 'graphql',
          useGlobalPrefix: true,
          playground: false,
          graphiql: isDev,
          introspection: isDev,
          context: ({ req, res }: { req: Request; res: Response }) => ({
            req,
            res,
          }),
        };
      },
    }),
    PrismaModule,
    AuthModule,
    AnalyticsModule,
    OrdersModule,
    ProductsModule,
    SessionsModule,
    WarehousesModule,
    InventoryGraphqlModule,
    HealthModule,
  ],
  providers: [
    RedisEventBridgeService,
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
