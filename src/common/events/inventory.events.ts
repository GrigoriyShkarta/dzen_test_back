export const InventoryEventNames = {
  ORDER_CREATED: 'inventory.order.created',
  ORDER_DELETED: 'inventory.order.deleted',
  PRODUCT_CREATED: 'inventory.product.created',
  PRODUCT_DELETED: 'inventory.product.deleted',
} as const;

export type InventoryChangeEntity = 'order' | 'product';
export type InventoryChangeAction = 'created' | 'deleted';

export interface OrderCreatedEvent {
  orderId: number;
  title: string;
}

export interface OrderDeletedEvent {
  orderId: number;
}

export interface ProductCreatedEvent {
  productId: number;
  orderId: number;
}

export interface ProductDeletedEvent {
  productId: number;
  orderId: number;
}

export interface InventoryChangedPayload {
  entity: InventoryChangeEntity;
  action: InventoryChangeAction;
  orderId: number;
  productId?: number;
  timestamp: string;
}
