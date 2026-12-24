import { Inject, Injectable } from '@nestjs/common';
import {
  CONTACT_FIELDS,
  DEFAULT_SHIPPING_POLICY,
  ContactInfo,
  PAGO_MOVIL_FIELDS,
  PagoMovilAccount,
  SOCIAL_NETWORKS,
  SettingKey,
  Settings,
  SettingsRepository,
  type ShippingPolicy,
  SocialLinks,
  StoredRate,
  parseEmailList,
} from '../domain/settings.js';

@Injectable()
export class SettingsService {
  constructor(
    private readonly settings: SettingsRepository,
    @Inject(DEFAULT_SHIPPING_POLICY) private readonly defaultShipping: ShippingPolicy,
  ) {}

  public async shippingPolicy(): Promise<ShippingPolicy> {
    const stored = (await this.settings.findAll()).get(SettingKey.ShippingPolicy);
    return stored ? (JSON.parse(stored) as ShippingPolicy) : this.defaultShipping;
  }

  public async updateShippingPolicy(
    policy: ShippingPolicy,
    actor: string,
  ): Promise<ShippingPolicy> {
    const rates = policy.rates
      .map(({ upToKg, cost }) => ({ upToKg, cost }))
      .sort((a, b) => a.upToKg - b.upToKg);
    const { overCost, freeFromEnabled, freeFrom } = policy;
    await this.settings.upsert(
      SettingKey.ShippingPolicy,
      JSON.stringify({ rates, overCost, freeFromEnabled, freeFrom }),
      actor,
    );
    return this.shippingPolicy();
  }

  public async get(): Promise<Settings> {
    const stored = await this.settings.findAll();
    return {
      orderNotificationEmail:
        stored.get(SettingKey.OrderNotificationEmail) ?? null,
    };
  }

  /** Replaces every parameter. A blank value clears it, which goes back to "not set". */
  public async update(settings: Settings, actor: string): Promise<Settings> {
    await this.write(
      SettingKey.OrderNotificationEmail,
      parseEmailList(settings.orderNotificationEmail).join(', '),
      actor,
    );
    return this.get();
  }

  /** Where to tell the owner about a new purchase. Empty when the owner has not asked for it. */
  public async orderNotificationEmails(): Promise<string[]> {
    return parseEmailList((await this.get()).orderNotificationEmail);
  }

  /** Whether the storefront is closed for visitors ("under construction"). Off unless an admin turned it on. */
  public async maintenance(): Promise<boolean> {
    return (await this.settings.findAll()).get(SettingKey.Maintenance) === 'true';
  }

  public async updateMaintenance(enabled: boolean, actor: string): Promise<boolean> {
    if (enabled) {
      await this.settings.upsert(SettingKey.Maintenance, 'true', actor);
    } else {
      await this.settings.remove(SettingKey.Maintenance);
    }
    return this.maintenance();
  }

  /** The footer's links. A network without an address is `null`, so the storefront leaves it out. */
  public async socialLinks(): Promise<SocialLinks> {
    const stored = await this.settings.findAll();
    return this.socialFrom(stored);
  }

  /** Replaces all the links. A blank one clears that network. */
  public async updateSocialLinks(
    links: SocialLinks,
    actor: string,
  ): Promise<SocialLinks> {
    for (const network of SOCIAL_NETWORKS) {
      await this.write(`social.${network}`, links[network], actor);
    }
    return this.socialLinks();
  }

  /** The store's public contact details. A field that is not set is `null`, so the storefront leaves it out. */
  public async contactInfo(): Promise<ContactInfo> {
    const stored = await this.settings.findAll();
    return Object.fromEntries(
      CONTACT_FIELDS.map((field) => [field, stored.get(`contact.${field}`) ?? null]),
    ) as ContactInfo;
  }

  /** Replaces the contact details. A blank one clears that field. */
  public async updateContactInfo(
    contact: ContactInfo,
    actor: string,
  ): Promise<ContactInfo> {
    for (const field of CONTACT_FIELDS) {
      await this.write(`contact.${field}`, contact[field], actor);
    }
    return this.contactInfo();
  }

  public async pagoMovilAccount(): Promise<PagoMovilAccount> {
    const stored = await this.settings.findAll();
    return Object.fromEntries(
      PAGO_MOVIL_FIELDS.map((field) => [field, stored.get(`pagomovil.${field}`) ?? null]),
    ) as PagoMovilAccount;
  }

  public async updatePagoMovilAccount(
    account: PagoMovilAccount,
    actor: string,
  ): Promise<PagoMovilAccount> {
    for (const field of PAGO_MOVIL_FIELDS) {
      await this.write(`pagomovil.${field}`, account[field], actor);
    }
    return this.pagoMovilAccount();
  }

  public async messagesDigestSentAt(): Promise<Date | null> {
    const value = (await this.settings.findAll()).get(SettingKey.MessagesDigestSentAt);
    const sentAt = new Date(value ?? '');
    return value && !Number.isNaN(sentAt.getTime()) ? sentAt : null;
  }

  public async saveMessagesDigestSentAt(sentAt: Date, actor: string): Promise<void> {
    await this.settings.upsert(SettingKey.MessagesDigestSentAt, sentAt.toISOString(), actor);
  }

  public async storedRate(): Promise<StoredRate | null> {
    const stored = await this.settings.findAll();
    const rate = Number(stored.get(SettingKey.PagoMovilRate));
    const updatedAt = new Date(stored.get(SettingKey.PagoMovilRateAt) ?? '');
    return Number.isFinite(rate) && rate > 0 && !Number.isNaN(updatedAt.getTime())
      ? { rate, updatedAt }
      : null;
  }

  public async saveRate(rate: StoredRate, actor: string): Promise<void> {
    await this.settings.upsert(SettingKey.PagoMovilRate, String(rate.rate), actor);
    await this.settings.upsert(SettingKey.PagoMovilRateAt, rate.updatedAt.toISOString(), actor);
  }

  private socialFrom(stored: Map<string, string>): SocialLinks {
    return Object.fromEntries(
      SOCIAL_NETWORKS.map((network) => [
        network,
        stored.get(`social.${network}`) ?? null,
      ]),
    ) as SocialLinks;
  }

  private async write(
    key: SettingKey,
    value: string | null,
    actor: string,
  ): Promise<void> {
    const text = value?.trim();
    if (text) {
      await this.settings.upsert(key, text, actor);
    } else {
      await this.settings.remove(key);
    }
  }
}
