import { Injectable } from '@nestjs/common';
import {
  CONTACT_FIELDS,
  ContactInfo,
  SOCIAL_NETWORKS,
  SettingKey,
  Settings,
  SettingsRepository,
  SocialLinks,
} from '../domain/settings.js';

@Injectable()
export class SettingsService {
  constructor(private readonly settings: SettingsRepository) {}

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
      settings.orderNotificationEmail,
      actor,
    );
    return this.get();
  }

  /** Where to tell the owner about a new purchase, or `null` when the owner has not asked for it. */
  public async orderNotificationEmail(): Promise<string | null> {
    return (await this.get()).orderNotificationEmail;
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
