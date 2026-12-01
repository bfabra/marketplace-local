export type TicketType =
  | 'Consulta general'
  | 'Reclamo por producto'
  | 'Devolución'
  | 'Problema con envío'
  | 'Soporte Comercio';

export type TicketStatus = 'open' | 'in_review' | 'resolved' | 'closed';

export interface TicketMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderRole: 'customer' | 'merchant' | 'admin';
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  storeId?: string;
  orderId?: string;
  type: TicketType;
  subject: string;
  description: string;
  status: TicketStatus;
  messages?: TicketMessage[];
  createdAt: string;
  updatedAt?: string;
}

