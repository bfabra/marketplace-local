/**
 * COMPRALOCAL — RESEÑAS VERIFICADAS Y PRESTIGIO DE COMERCIOS
 * Contratos de datos TypeScript para el sistema de reputación y opiniones.
 * 
 * Reglas de negocio obligatorias:
 * 1. Solo compradores con pedidos en estado 'delivered' o 'picked_up' pueden opinar.
 * 2. Un comprador solo puede emitir 1 reseña por producto (editable).
 * 3. Un comprador solo puede emitir 1 valoración de 1 a 5 estrellas por comercio (editable).
 * 4. Reseñas admiten texto, hasta 5 fotos y 1 video de hasta 30 segundos.
 * 5. Se prohíbe la autovaloración (dueño o colaboradores valorando su propio comercio).
 */

export type ReviewStatus = 'publicada' | 'en_revision' | 'oculta';
export type MediaType = 'photo' | 'video';
export type ReportReason = 'spam' | 'inapropiado' | 'falso' | 'agresivo' | 'otro';
export type ReportStatus = 'pendiente' | 'revisado' | 'descartado';

export interface ReviewMedia {
  id: string;
  reviewId: string;
  mediaType: MediaType;
  url: string;
  thumbnailUrl?: string;
  durationSeconds?: number; // Máximo 30 segundos si mediaType === 'video'
  fileSizeBytes: number;
  orderIndex: number;
  createdAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  storeId: string;
  buyerId: string;
  buyerNameSnapshot: string;
  buyerAvatarSnapshot?: string;
  orderId: string; // Pedido verificado que habilita la reseña
  rating: number; // Entero de 1 a 5
  title?: string;
  comment: string;
  isVerifiedPurchase: true; // Solo compradores verificados pueden crearla
  status: ReviewStatus;
  media: ReviewMedia[];
  likesCount: number;
  storeResponse?: {
    comment: string;
    respondedAt: string;
    respondedByUserId: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface StoreRating {
  id: string;
  storeId: string;
  buyerId: string;
  buyerNameSnapshot: string;
  orderId: string; // Pedido verificado que habilita la calificación
  rating: number; // Entero de 1 a 5
  comment?: string;
  isVerifiedPurchase: true;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewReport {
  id: string;
  reviewId: string;
  reporterUserId: string;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  createdAt: string;
}

export interface ProductRatingSummary {
  productId: string;
  averageRating: number; // Ej: 4.8
  totalReviews: number;
  ratingDistribution: {
    5: number;
    4: number;
    3: number;
    2: number;
    1: number;
  };
  verifiedPurchasesCount: number;
}

export interface StoreRatingSummary {
  storeId: string;
  averageRating: number; // Ej: 4.9
  totalRatings: number;
  ratingDistribution: {
    5: number;
    4: number;
    3: number;
    2: number;
    1: number;
  };
}
