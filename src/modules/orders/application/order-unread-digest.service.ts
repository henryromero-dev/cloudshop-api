import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Mailer } from '../../mail/domain/mailer.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { STORE_NAME } from '../domain/order-document.js';
import {
  OrderMessageRepository,
  UNREAD_DIGEST_CHECK_MS,
  UNREAD_DIGEST_MAX_THREADS,
  digestIsDue,
} from '../domain/order-message.js';
import { STOREFRONT_BASE_URL } from '../domain/order-notification.js';
import { buildUnreadDigest } from '../domain/order-unread-digest.js';

/**
 * Tells the owner, by email, that customer messages are waiting. Not once per message: at most once every few hours,
 * and only while there is something unread. The time of the last one is kept in the settings, so a restart does not
 * send it again. One instance of the API is assumed (as everywhere else in this project).
 */
@Injectable()
export class OrderUnreadDigestService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OrderUnreadDigestService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly messages: OrderMessageRepository,
    private readonly mailer: Mailer,
    private readonly settings: SettingsService,
    @Inject(STOREFRONT_BASE_URL) private readonly baseUrl: string,
  ) {}

  public onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.tryNotify(), UNREAD_DIGEST_CHECK_MS);
    this.timer.unref();
  }

  public onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Sends the digest if it is due, there is an address to send it to and something is unread. Never throws: it runs on
   * a timer, so a mail problem is only logged and tried again at the next turn. Returns whether it was sent.
   */
  public async tryNotify(now: Date = new Date()): Promise<boolean> {
    try {
      if (!this.mailer.enabled) {
        return false;
      }
      if (!digestIsDue(await this.settings.messagesDigestSentAt(), now)) {
        return false;
      }
      const to = await this.settings.orderNotificationEmails();
      if (!to.length) {
        return false;
      }
      const overview = await this.messages.unreadOverview(UNREAD_DIGEST_MAX_THREADS);
      if (overview.totalMessages === 0) {
        return false;
      }
      await this.mailer.send({ to, ...buildUnreadDigest({ overview, storeName: STORE_NAME, baseUrl: this.baseUrl }) });
      await this.settings.saveMessagesDigestSentAt(now, 'system');
      return true;
    } catch (error) {
      this.logger.error(`Could not send the digest of unread messages: ${String(error)}`);
      return false;
    }
  }
}
