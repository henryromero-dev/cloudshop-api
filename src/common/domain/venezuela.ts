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
