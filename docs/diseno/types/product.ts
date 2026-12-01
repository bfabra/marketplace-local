export type ShippingCategory = 'chico' | 'mediano' | 'pesado' | 'grande' | 'voluminoso' | 'especial';

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  order: number;
  isMain: boolean;
}

export interface Product {
  id: string;
  storeId: string;
  name: string;
  description?: string;
  price: number;
  priceOriginal?: number;
  category: string;
  subcategory?: string;
  brand?: string;
  sku?: string;
  stock: number;
  condition?: 'Nuevo' | 'Usado' | 'Reacondicionado';
  shippingCategory?: ShippingCategory;
  image: string;
  images?: ProductImage[];
  attributes?: Record<string, string>;
  isActive: boolean;
  createdAt?: string;
}

