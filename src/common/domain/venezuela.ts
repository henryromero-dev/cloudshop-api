/** The store sells and ships within Venezuela: its country code (ISO 3166-1 alpha-2). */
export const VENEZUELA = 'VE';

/**
 * The 24 federal entities of Venezuela (23 states and the Capital District), as written in addresses.
 * Keep it in sync with the dropdown of the storefront app (`core/model/venezuela.model.ts`).
 */
export const VENEZUELA_STATES = [
  'Amazonas',
  'Anzoátegui',
  'Apure',
  'Aragua',
  'Barinas',
  'Bolívar',
  'Carabobo',
  'Cojedes',
  'Delta Amacuro',
  'Distrito Capital',
  'Falcón',
  'Guárico',
  'La Guaira',
  'Lara',
  'Mérida',
  'Miranda',
  'Monagas',
  'Nueva Esparta',
  'Portuguesa',
  'Sucre',
  'Táchira',
  'Trujillo',
  'Yaracuy',
  'Zulia',
] as const;

export const isVenezuelanState = (value: unknown): boolean =>
  typeof value === 'string' &&
  (VENEZUELA_STATES as readonly string[]).includes(value);

export const VENEZUELA_BANKS: Record<string, string> = {
  '0102': 'Banco de Venezuela',
  '0104': 'Venezolano de Crédito',
  '0105': 'Mercantil',
  '0108': 'Provincial',
  '0114': 'Bancaribe',
  '0115': 'Banco Exterior',
  '0128': 'Banco Caroní',
  '0134': 'Banesco',
  '0137': 'Sofitasa',
  '0138': 'Banco Plaza',
  '0146': 'Bangente',
  '0151': 'BFC Banco Fondo Común',
  '0156': '100% Banco',
  '0157': 'DelSur',
  '0163': 'Banco del Tesoro',
  '0166': 'Banco Agrícola de Venezuela',
  '0168': 'Bancrecer',
  '0169': 'Mi Banco',
  '0171': 'Banco Activo',
  '0172': 'Bancamiga',
  '0174': 'Banplus',
  '0175': 'Banco Bicentenario',
  '0177': 'Banfanb',
  '0191': 'BNC Nacional de Crédito',
};

export const VENEZUELA_BANK_CODES = Object.keys(VENEZUELA_BANKS);

export const VENEZUELA_MOBILE_PHONE = /^04\d{9}$/;

export const VENEZUELA_DOCUMENT = /^[VEJGPvejgp]?-?\d{5,10}$/;
