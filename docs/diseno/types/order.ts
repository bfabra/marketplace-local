/**
 * Estados del pedido en CompraLocal:
 * - pending: Recibido por la plataforma, pendiente de confirmación por el comercio.
 * - confirmed: Aceptado/confirmado por el comercio.
 * - rejected: Rechazado por el comercio (por falta de stock, fuera de radio, etc.).
 * - preparing: En preparación / empaquetado.
 * - dispatched: Despachado / en camino (modalidad domicilio).
 * - ready_for_pickup: Listo para retiro en el local (modalidad retiro).
 * - delivered: Entregado exitosamente en domicilio del comprador.
 * - picked_up: Retirado exitosamente por el comprador en mostrador.
 * - cancelled: Cancelado por el cliente o por mutuo acuerdo antes del despacho.
 */
export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'rejected'
  | 'preparing'
  | 'dispatched'
  | 'ready_for_pickup'
  | 'delivered'
  | 'picked_up'
  | 'cancelled';

export interface OrderStatusHistory {
  id: string;
  orderId: string;
  previousStatus?: OrderStatus;
  newStatus: OrderStatus;
  changedByUserId: string;
  notes?: string;
  createdAt: string;
}

/**
 * Snapshot histórico del producto y variante en el momento exacto de la compra.
 * No depende de modificaciones posteriores en el catálogo de productos.
 */
export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  variantId?: string;
  productNameSnapshot: string;
  productSkuSnapshot?: string;
  productBrandSnapshot?: string;
  variantNameSnapshot?: string;
  variantAttributesSnapshot?: Record<string, string>; // Ej: { "Color": "Negro", "Talle": "42" }
  productImageSnapshot?: string;
  unitPriceSnapshot: number;
  quantity: number;
  subtotal: number;
}

/**
 * Representa el grupo o sesión de compra del cliente en el checkout,
 * el cual puede incluir compras a varios comercios distintos.
 */
export interface OrderGroup {
  id: string;
  customerId: string;
  totalProductsAmount: number;
  totalShippingAmount: number;
  grandTotal: number;
  recipientName: string;
  recipientPhone: string;
  deliveryType: 'domicilio' | 'retiro';
  deliveryAddress?: string;
  department?: string;
  locality?: string;
  province?: string;
  customerNotes?: string;
  createdAt: string;
}

/**
 * Pedido INDEPENDIENTE generado por cada comercio individual involucrado en la compra.
 * Cada comercio solo accede, gestiona y visualiza sus propios pedidos.
 * Los pagos de clientes NO se procesan por Mercado Pago: se coordinan directamente (efectivo, transferencia o mostrador).
 */
export interface Order {
  id: string;
  orderGroupId: string;
  storeId: string;
  storeName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  assignedDeliveryUserId?: string; // Asignación para empleado con rol 'delivery'
  status: OrderStatus;
  items: OrderItem[];
  subtotalProducts: number;
  shippingCost: number;
  totalAmount: number;
  commissionFee: number; // Tasa por ítem vendido según modelo de negocio
  deliveryType: 'domicilio' | 'retiro';
  paymentMethod: 'efectivo' | 'transferencia' | 'mostrador';
  deliveryAddress?: string;
  department?: string;
  locality?: string;
  province?: string;
  statusHistory?: OrderStatusHistory[];
  createdAt: string;
  updatedAt?: string;
}


