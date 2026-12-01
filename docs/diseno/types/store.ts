import { StoreRole } from '@/lib/permissions/roles';

export interface StorePhone {
  country: string;
  type: 'WhatsApp' | 'Celular' | 'Fijo';
  number: string;
}

export interface StoreBranch {
  id: string;
  storeId: string;
  name: string;
  address: string;
  department: string;
  locality: string;
  province: string;
  isMain: boolean;
  phone?: string;
}

export interface StoreMember {
  id: string;
  storeId: string;
  userId: string;
  role: StoreRole;
  isActive: boolean;
  userEmail?: string;
  userFullName?: string;
  createdAt: string;
}

export interface Store {
  id: string;
  ownerId: string;
  name: string;
  cuit: string;
  category: string;
  rubro?: string;
  subcategory?: string;
  description: string;
  logoUrl?: string;
  coverUrl?: string;
  province: string;
  department: string;
  locality: string;
  address: string;
  phones: StorePhone[];
  isNew?: boolean;
  isActive: boolean;
  branches?: StoreBranch[];
  createdAt: string;
}

