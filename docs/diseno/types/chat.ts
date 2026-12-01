export interface ChatMessage {
  id: string;
  conversationId: string;
  senderType: 'customer' | 'store';
  senderId: string;
  text: string;
  createdAt: string;
}

export interface ChatConversation {
  id: string;
  storeId: string;
  customerId: string;
  storeName: string;
  customerName: string;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCountStore: number;
  unreadCountCustomer: number;
  createdAt: string;
}

