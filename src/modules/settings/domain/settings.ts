/** The social networks the footer can link to, in the order they are shown. */
export const SOCIAL_NETWORKS = [
  'instagram',
  'tiktok',
  'facebook',
  'pinterest',
] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

/** Profile address of the store on each network; `null` means "not set", and the storefront then shows no link. */
export type SocialLinks = Record<SocialNetwork, string | null>;

/** How customers can reach the store; each one is optional and the storefront only shows the ones that are set. */
export const CONTACT_FIELDS = ['email', 'phone'] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];
export type ContactInfo = Record<ContactField, string | null>;

/** The store's Pago Móvil account: where customers send the money. Every field is needed for the method to be offered. */
export const PAGO_MOVIL_FIELDS = ['bankCode', 'phone', 'document'] as const;
export type PagoMovilField = (typeof PAGO_MOVIL_FIELDS)[number];
export type PagoMovilAccount = Record<PagoMovilField, string | null>;

/** The last bolívar rate fetched, kept so Pago Móvil survives a restart while the rate source is down. */
export interface StoredRate {
  rate: number;
  updatedAt: Date;
}

/** Shipping cost of a parcel weighing up to `upToKg`. */
export interface ShippingRate {
  upToKg: number;
  cost: number;
}

/** How shipping is charged: by the weight of the parcel, and free from a purchase amount when that is switched on. */
export interface ShippingPolicy {
  /** Lightest first. */
  rates: ShippingRate[];
  /** Charged above the heaviest rate, or for any weight while there are no rates. */
  overCost: number;
  freeFromEnabled: boolean;
  freeFrom: number;
}

/** The policy in force while the admin has not saved one. */
export const DEFAULT_SHIPPING_POLICY = Symbol('DEFAULT_SHIPPING_POLICY');

/** The most addresses that can receive the notice of a purchase. */
export const MAX_NOTIFICATION_EMAILS = 10;

/** The addresses in a list typed with commas (or semicolons), without blanks or repeats. */
export function parseEmailList(text: string | null | undefined): string[] {
  const seen = new Set<string>();
  return (text ?? '')
    .split(/[,;]/)
    .map((email) => email.trim())
    .filter((email) => {
      const key = email.toLowerCase();
      if (!email || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

/**
 * Every store-wide parameter, with the key it is stored under. Adding a setting means adding a key here,
 * a field to `Settings`, and its mapping in `SettingsService`.
 */
export const SettingKey = {
  OrderNotificationEmail: 'orders.notification_email',
  /** "true" while the storefront is closed for visitors; the row does not exist otherwise. */
  Maintenance: 'site.maintenance',
  PagoMovilRate: 'pagomovil.rate',
  PagoMovilRateAt: 'pagomovil.rate_at',
  MessagesDigestSentAt: 'messages.digest_sent_at',
  /** The whole `ShippingPolicy` as JSON, so its rates are replaced all at once. */
  ShippingPolicy: 'shipping.policy',
} as const;
export type SettingKey =
  | (typeof SettingKey)[keyof typeof SettingKey]
  | `social.${SocialNetwork}`
  | `contact.${ContactField}`
  | `pagomovil.${PagoMovilField}`;

/** The parameters as the rest of the app sees them; `null` means "not set". */
export interface Settings {
  /** Where the owner is told about every new purchase. Not set = no notification. */
  orderNotificationEmail: string | null;
}

export abstract class SettingsRepository {
  /** Stored values by key; settings that were never set (or were cleared) are absent. */
  public abstract findAll(): Promise<Map<string, string>>;
  public abstract upsert(
    key: SettingKey,
    value: string,
    actor: string,
  ): Promise<void>;
  public abstract remove(key: SettingKey): Promise<void>;
}
