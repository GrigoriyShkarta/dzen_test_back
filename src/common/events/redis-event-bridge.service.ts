import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import Redis from 'ioredis';
import { InventoryEventNames } from './inventory.events';

const DOMAIN_EVENTS_CHANNEL = 'inventory:domain_events';

interface SerializedDomainEvent {
  eventName: string;
  payload: unknown;
}

const BRIDGED_EVENTS = [
  InventoryEventNames.ORDER_CREATED,
  InventoryEventNames.ORDER_DELETED,
  InventoryEventNames.PRODUCT_CREATED,
  InventoryEventNames.PRODUCT_DELETED,
] as const;

/**
 * Bridges NestJS EventEmitter2 domain events over Redis Pub/Sub when running
 * in split microservice topology:
 * - SERVICE_ROLE=api      -> publishes local domain events to Redis
 * - SERVICE_ROLE=realtime -> subscribes to Redis and re-emits locally for SessionsGateway
 * - SERVICE_ROLE=monolith -> no-op (in-process EventEmitter2 handles everything)
 */
@Injectable()
export class RedisEventBridgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisEventBridgeService.name);
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;
  private readonly localListeners: Array<{
    eventName: string;
    handler: (payload: unknown) => void;
  }> = [];

  constructor(
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async onModuleInit(): Promise<void> {
    const redisUrl = this.configService.get<string>('REDIS_URL')?.trim();
    const serviceRole = (
      this.configService.get<string>('SERVICE_ROLE') ?? 'monolith'
    )
      .trim()
      .toLowerCase();

    if (!redisUrl || serviceRole === 'monolith') {
      return;
    }

    if (serviceRole === 'api') {
      this.publisher = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
      this.publisher.on('error', (err) => {
        this.logger.error(`RedisEventBridge publisher error: ${err.message}`);
      });

      for (const eventName of BRIDGED_EVENTS) {
        const handler = (payload: unknown) => {
          if (!this.publisher) return;
          const message: SerializedDomainEvent = { eventName, payload };
          void this.publisher
            .publish(DOMAIN_EVENTS_CHANNEL, JSON.stringify(message))
            .catch((err: unknown) => {
              const msg = err instanceof Error ? err.message : String(err);
              this.logger.warn(
                `Failed to publish ${eventName} to Redis: ${msg}`,
              );
            });
        };
        this.eventEmitter.on(eventName, handler);
        this.localListeners.push({ eventName, handler });
      }
      this.logger.log(
        `RedisEventBridge active in API publisher mode (channel=${DOMAIN_EVENTS_CHANNEL})`,
      );
      return;
    }

    if (serviceRole === 'realtime') {
      this.subscriber = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
      this.subscriber.on('error', (err) => {
        this.logger.error(`RedisEventBridge subscriber error: ${err.message}`);
      });
      this.subscriber.on('message', (_channel: string, raw: string) => {
        try {
          const parsed = JSON.parse(raw) as SerializedDomainEvent;
          if (parsed?.eventName && parsed.payload !== undefined) {
            this.eventEmitter.emit(parsed.eventName, parsed.payload);
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(`Invalid Redis domain event payload: ${msg}`);
        }
      });

      await this.subscriber.subscribe(DOMAIN_EVENTS_CHANNEL);
      this.logger.log(
        `RedisEventBridge active in Realtime subscriber mode (channel=${DOMAIN_EVENTS_CHANNEL})`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    for (const { eventName, handler } of this.localListeners) {
      this.eventEmitter.off(eventName, handler);
    }
    this.localListeners.length = 0;

    if (this.subscriber) {
      try {
        await this.subscriber.unsubscribe(DOMAIN_EVENTS_CHANNEL);
        await this.subscriber.quit();
      } catch {
        // Ignore shutdown errors
      }
      this.subscriber = null;
    }

    if (this.publisher) {
      try {
        await this.publisher.quit();
      } catch {
        // Ignore shutdown errors
      }
      this.publisher = null;
    }
  }
}
