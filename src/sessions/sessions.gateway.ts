import { Logger, OnModuleDestroy } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  InventoryChangedPayload,
  InventoryEventNames,
  OrderCreatedEvent,
  OrderDeletedEvent,
  ProductCreatedEvent,
  ProductDeletedEvent,
} from '../common/events/inventory.events';
import { parseCorsOrigins } from '../config/env.validation';
import { SessionsService } from './sessions.service';

export interface ActiveSessionsPayload {
  count: number;
}

const DEFAULT_BROADCAST_INTERVAL_MS = 150;
const DEFAULT_MAX_CONNECTIONS_PER_IP = 30;
const MAX_WS_PAYLOAD_BYTES = 16 * 1024;

@WebSocketGateway({
  maxHttpBufferSize: MAX_WS_PAYLOAD_BYTES,
  cors: {
    origin: parseCorsOrigins(process.env.CORS_ORIGINS),
    credentials: true,
  },
})
export class SessionsGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  private readonly logger = new Logger(SessionsGateway.name);
  private readonly broadcastIntervalMs: number;
  private readonly maxConnectionsPerIp: number;
  private readonly socketsByIp = new Map<string, Set<string>>();
  private readonly ipBySocketId = new Map<string, string>();
  private broadcastTimer: NodeJS.Timeout | null = null;

  @WebSocketServer()
  server!: Server;

  constructor(private readonly sessionsService: SessionsService) {
    const parsed = Number(process.env.WS_BROADCAST_INTERVAL_MS);
    this.broadcastIntervalMs =
      Number.isFinite(parsed) && parsed >= 0
        ? parsed
        : DEFAULT_BROADCAST_INTERVAL_MS;

    const parsedMaxPerIp = Number(process.env.WS_MAX_CONNECTIONS_PER_IP);
    this.maxConnectionsPerIp =
      Number.isInteger(parsedMaxPerIp) && parsedMaxPerIp > 0
        ? parsedMaxPerIp
        : DEFAULT_MAX_CONNECTIONS_PER_IP;
  }

  onModuleDestroy(): void {
    if (this.broadcastTimer) {
      clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
  }

  handleConnection(client: Socket): void {
    const clientIp = client.handshake?.address || 'unknown';
    let ipSet = this.socketsByIp.get(clientIp);
    if (!ipSet) {
      ipSet = new Set<string>();
      this.socketsByIp.set(clientIp, ipSet);
    }

    if (ipSet.size >= this.maxConnectionsPerIp) {
      this.logger.warn(
        `Rejected WebSocket connection ${client.id}: IP limit (${this.maxConnectionsPerIp}) reached`,
      );
      client.disconnect(true);
      return;
    }

    ipSet.add(client.id);
    this.ipBySocketId.set(client.id, clientIp);

    const count = this.sessionsService.addSession(client.id);
    this.logger.debug(`Socket connected: ${client.id} (active=${count})`);
    // Send authoritative count immediately to the newly connected tab
    client.emit('activeSessions', { count } satisfies ActiveSessionsPayload);
    // Coalesce global broadcasts to avoid O(N^2) storms during traffic bursts
    this.scheduleCountBroadcast();
  }

  handleDisconnect(client: Socket): void {
    const trackedIp = this.ipBySocketId.get(client.id);
    if (!trackedIp) {
      return;
    }

    this.ipBySocketId.delete(client.id);
    const ipSet = this.socketsByIp.get(trackedIp);
    if (ipSet) {
      ipSet.delete(client.id);
      if (ipSet.size === 0) {
        this.socketsByIp.delete(trackedIp);
      }
    }

    this.sessionsService.removeSession(client.id);
    this.logger.debug(
      `Socket disconnected: ${client.id} (active=${this.sessionsService.getActiveCount()})`,
    );
    this.scheduleCountBroadcast();
  }

  @OnEvent(InventoryEventNames.ORDER_CREATED)
  handleOrderCreated(event: OrderCreatedEvent): void {
    this.broadcastInventoryChange({
      entity: 'order',
      action: 'created',
      orderId: event.orderId,
      timestamp: new Date().toISOString(),
    });
  }

  @OnEvent(InventoryEventNames.ORDER_DELETED)
  handleOrderDeleted(event: OrderDeletedEvent): void {
    this.broadcastInventoryChange({
      entity: 'order',
      action: 'deleted',
      orderId: event.orderId,
      timestamp: new Date().toISOString(),
    });
  }

  @OnEvent(InventoryEventNames.PRODUCT_CREATED)
  handleProductCreated(event: ProductCreatedEvent): void {
    this.broadcastInventoryChange({
      entity: 'product',
      action: 'created',
      orderId: event.orderId,
      productId: event.productId,
      timestamp: new Date().toISOString(),
    });
  }

  @OnEvent(InventoryEventNames.PRODUCT_DELETED)
  handleProductDeleted(event: ProductDeletedEvent): void {
    this.broadcastInventoryChange({
      entity: 'product',
      action: 'deleted',
      orderId: event.orderId,
      productId: event.productId,
      timestamp: new Date().toISOString(),
    });
  }

  private scheduleCountBroadcast(): void {
    if (this.broadcastTimer) {
      return;
    }

    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null;
      if (!this.server) return;
      const payload: ActiveSessionsPayload = {
        count: this.sessionsService.getActiveCount(),
      };
      this.server.emit('activeSessions', payload);
    }, this.broadcastIntervalMs);
  }

  private broadcastInventoryChange(payload: InventoryChangedPayload): void {
    if (!this.server) return;
    this.server.emit('inventoryChanged', payload);
  }
}
