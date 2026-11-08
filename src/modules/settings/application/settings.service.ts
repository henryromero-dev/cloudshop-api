import { Injectable } from '@nestjs/common';
import {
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
