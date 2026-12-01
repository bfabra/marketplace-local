export type AuditAction =
  | 'store:created'
  | 'store:updated'
  | 'product:created'
  | 'product:updated'
  | 'product:deleted'
  | 'order:status_changed'
  | 'member:invited'
  | 'member:removed'
  | 'subscription:changed'
  | 'user:login';

export interface AuditLogEntry {
  id: string;
  storeId?: string;
  userId: string;
  action: AuditAction;
  entityType: 'store' | 'product' | 'order' | 'member' | 'subscription' | 'user';
  entityId: string;
  changes?: Record<string, { before: unknown; after: unknown }>;
  ipAddress?: string;
  createdAt: string;
}

