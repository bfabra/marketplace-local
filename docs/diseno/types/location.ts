export interface Locality {
  id: string;
  name: string;
  postalCode?: string;
}

export interface Department {
  id: string;
  name: string;
  localities: string[];
}

export interface Province {
  id: string;
  name: string;
  code: string; // e.g. 'AR-J' para San Juan
  departments: Record<string, string[]>;
}

export interface Country {
  code: string; // 'AR'
  name: string; // 'Argentina'
  phonePrefix: string; // '+54'
  provinces: Province[];
}

