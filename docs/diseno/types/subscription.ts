export type PlanTier = 'free' | 'standard' | 'pro';

/**
 * Plan de suscripción comercial.
 * IMPORTANTE: Cada comercio tiene su propia suscripción independiente.
 * Los límites de productos y sucursales se aplican por comercio individual, NO globalmente al propietario.
 * En producción, maxProductsPerStore lo define el superadmin (Admin → Suscripciones → Planes).
 * Referencia inicial del Plan Gratuito: 25 productos.
 */
export interface SubscriptionPlan {
  id: PlanTier;
  name: string;
  priceMonthly: number;
  maxProductsPerStore: number;
  maxBranchesPerStore: number;
  features: string[];
  isActive: boolean;
}

export type SubscriptionStatus =
  | 'active'
  | 'pending'
  | 'past_due'
  | 'paused'
  | 'cancelled';

/**
 * Suscripción individual asociada a un comercio específico.
 * Administrada exclusivamente por el 'owner' del comercio.
 */
export interface StoreSubscription {
  id: string;
  storeId: string;
  planId: PlanTier;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  mpPreapprovalId?: string; // ID de suscripción/preapproval de Mercado Pago
  mpPayerId?: string;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface SubscriptionPayment {
  id: string;
  subscriptionId: string;
  storeId: string;
  mpPaymentId?: string;
  amount: number;
  status: 'approved' | 'pending' | 'rejected';
  paidAt?: string;
  createdAt: string;
}

export interface WebhookEvent {
  id: string;
  source: 'mercadopago' | 'supabase';
  eventType: string;
  payload: Record<string, unknown>;
  processed: boolean;
  processedAt?: string;
  createdAt: string;
}


