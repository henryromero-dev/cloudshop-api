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

/**
 * Every store-wide parameter, with the key it is stored under. Adding a setting means adding a key here,
 * a field to `Settings`, and its mapping in `SettingsService`.
 */
export const SettingKey = {
  OrderNotificationEmail: 'orders.notification_email',
  /** "true" while the storefront is closed for visitors; the row does not exist otherwise. */
  Maintenance: 'site.maintenance',
} as const;
export type SettingKey =
  | (typeof SettingKey)[keyof typeof SettingKey]
  | `social.${SocialNetwork}`;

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
