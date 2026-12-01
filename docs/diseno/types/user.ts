/**
 * COMPRALOCAL — TIPOS DE USUARIO Y PERFILES
 */

export interface User {
  id: string;
  email: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  dni?: string;
  phoneCountry?: string;
  phoneType?: 'WhatsApp' | 'Celular' | 'Fijo';
  phoneNumber?: string;
  phone?: string;
  avatarUrl?: string | null;
  initials?: string;
  isMerchant?: boolean;
  createdAt: string;
}

export interface Address {
  id: string;
  userId: string;
  country: string;
  province: string;
  department: string;
  locality: string;
  street: string;
  number: string;
  neighborhood?: string;
  houseBlock?: string;
  floorApt?: string;
  references?: string;
  latitude?: number;
  longitude?: number;
  isDefault: boolean;
}

