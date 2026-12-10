import { Logger, OnModuleDestroy } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtVerifierService } from '../auth/jwt-verifier.service';
import type { AuthenticatedUser } from '../auth/types/jwt-payload';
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

interface AuthenticatedSocketData {
  user?: AuthenticatedUser;
}

interface AuthRefreshPayload {
  token?: string;
}

const DEFAULT_BROADCAST_INTERVAL_MS = 150;
const DEFAULT_INVENTORY_COALESCE_MS = 50;
const DEFAULT_MAX_CONNECTIONS_PER_IP = 30;
const MAX_WS_PAYLOAD_BYTES = 16 * 1024;
const AUTHENTICATED_ROOM = 'authenticated';

function extractSocketToken(client: Socket): string | null {
  const auth = client.handshake?.auth as Record<string, unknown> | undefined;
  const authToken = auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.trim();
  }

  const headerAuth = client.handshake?.headers?.authorization;
  if (typeof headerAuth === 'string') {
    const [scheme, token] = headerAuth.split(' ');
    if (scheme?.toLowerCase() === 'bearer' && token?.trim()) {
      return token.trim();
    }
  }

  return null;
}

@WebSocketGateway({
  maxHttpBufferSize: MAX_WS_PAYLOAD_BYTES,
  cors: {
    origin: parseCorsOrigins(process.env.CORS_ORIGINS),
    credentials: true,
  },
})
export class SessionsGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  private readonly logger = new Logger(SessionsGateway.name);
  private readonly broadcastIntervalMs: number;
  private readonly inventoryCoalesceMs: number;
  private readonly maxConnectionsPerIp: number;
  private readonly socketsByIp = new Map<string, Set<string>>();
  private readonly ipBySocketId = new Map<string, string>();
  private broadcastTimer: NodeJS.Timeout | null = null;
  private inventoryTimer: NodeJS.Timeout | null = null;
  private readonly pendingInventoryEvents = new Map<
    string,
    InventoryChangedPayload
  >();

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly sessionsService: SessionsService,
    private readonly jwtVerifier: JwtVerifierService,
  ) {
    const parsed = Number(process.env.WS_BROADCAST_INTERVAL_MS);
    this.broadcastIntervalMs =
      Number.isFinite(parsed) && parsed >= 0
        ? parsed
        : DEFAULT_BROADCAST_INTERVAL_MS;

    const parsedInventoryCoalesce = Number(
      process.env.WS_INVENTORY_COALESCE_MS,
    );
    this.inventoryCoalesceMs =
      Number.isFinite(parsedInventoryCoalesce) && parsedInventoryCoalesce >= 0
        ? parsedInventoryCoalesce
        : DEFAULT_INVENTORY_COALESCE_MS;

    const parsedMaxPerIp = Number(process.env.WS_MAX_CONNECTIONS_PER_IP);
    this.maxConnectionsPerIp =
      Number.isInteger(parsedMaxPerIp) && parsedMaxPerIp > 0
        ? parsedMaxPerIp
        : DEFAULT_MAX_CONNECTIONS_PER_IP;
  }

  afterInit(server: Server): void {
    server.use((socket, next) => {
      void this.authenticateSocketOptional(socket, next);
    });
  }

  onModuleDestroy(): void {
    if (this.broadcastTimer) {
      clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    if (this.inventoryTimer) {
      clearTimeout(this.inventoryTimer);
      this.inventoryTimer = null;
    }
    this.pendingInventoryEvents.clear();
  }

  async handleConnection(client: Socket): Promise<void> {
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

    const data = client.data as AuthenticatedSocketData;
    if (data?.user) {
      await client.join(AUTHENTICATED_ROOM);
    }

    const count = await this.sessionsService.addSession(client.id);
    this.logger.debug(
      `Socket connected: ${client.id} (auth=${Boolean(data?.user)}, active=${count})`,
    );
    // Send authoritative count immediately to the newly connected tab
    client.emit('activeSessions', { count } satisfies ActiveSessionsPayload);
    // Coalesce global broadcasts to avoid O(N^2) storms during traffic bursts
    this.scheduleCountBroadcast();
  }

  async handleDisconnect(client: Socket): Promise<void> {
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

    const count = await this.sessionsService.removeSession(client.id);
    this.logger.debug(`Socket disconnected: ${client.id} (active=${count})`);
    this.scheduleCountBroadcast();
  }

  /**
   * Allows clients to authenticate or refresh their JWT over an already-open
   * Socket.IO connection without disconnecting/reconnecting (prevents presence flicker).
   */
  @SubscribeMessage('auth:refresh')
  async handleAuthRefresh(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: AuthRefreshPayload,
  ): Promise<{ ok: boolean }> {
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    if (!token) {
      (client.data as AuthenticatedSocketData).user = undefined;
      await client.leave(AUTHENTICATED_ROOM);
      return { ok: false };
    }

    try {
      const user = await this.jwtVerifier.verifyAccessToken(token);
      (client.data as AuthenticatedSocketData).user = user;
      await client.join(AUTHENTICATED_ROOM);
      return { ok: true };
    } catch {
      (client.data as AuthenticatedSocketData).user = undefined;
      await client.leave(AUTHENTICATED_ROOM);
      return { ok: false };
    }
  }

  @SubscribeMessage('auth:logout')
  async handleAuthLogout(
    @ConnectedSocket() client: Socket,
  ): Promise<{ ok: boolean }> {
    (client.data as AuthenticatedSocketData).user = undefined;
    await client.leave(AUTHENTICATED_ROOM);
    return { ok: true };
  }

  @SubscribeMessage('sessions:sync')
  async handleSessionsSync(
    @ConnectedSocket() client: Socket,
  ): Promise<ActiveSessionsPayload> {
    const count = await this.sessionsService.getActiveCount();
    const payload: ActiveSessionsPayload = { count };
    client.emit('activeSessions', payload);
    return payload;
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
      void this.sessionsService.getActiveCount().then((count) => {
        if (!this.server) return;
        const payload: ActiveSessionsPayload = { count };
        this.server.emit('activeSessions', payload);
      });
    }, this.broadcastIntervalMs);
  }

  private broadcastInventoryChange(payload: InventoryChangedPayload): void {
    if (!this.server) return;
    if (this.inventoryCoalesceMs === 0) {
      this.server.to(AUTHENTICATED_ROOM).emit('inventoryChanged', payload);
      return;
    }

    const dedupKey = `${payload.entity}:${payload.action}:${payload.orderId}:${payload.productId ?? ''}`;
    this.pendingInventoryEvents.set(dedupKey, payload);

    if (this.inventoryTimer) {
      return;
    }

    this.inventoryTimer = setTimeout(() => {
      this.inventoryTimer = null;
      if (!this.server) return;
      const batch = Array.from(this.pendingInventoryEvents.values());
      this.pendingInventoryEvents.clear();
      for (const item of batch) {
        this.server.to(AUTHENTICATED_ROOM).emit('inventoryChanged', item);
      }
    }, this.inventoryCoalesceMs);
  }

  private async authenticateSocketOptional(
    socket: Socket,
    next: (err?: Error) => void,
  ): Promise<void> {
    const token = extractSocketToken(socket);
    // Allow anonymous connections for public active-tabs presence counter (e.g. /login)
    if (!token) {
      (socket.data as AuthenticatedSocketData).user = undefined;
      next();
      return;
    }

    // If a token was explicitly provided, validate it strictly
    try {
      const user = await this.jwtVerifier.verifyAccessToken(token);
      (socket.data as AuthenticatedSocketData).user = user;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  }
}
