import { Inject, Injectable, Logger } from '@nestjs/common';
import { Mailer } from '../../mail/domain/mailer.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { STORE_CURRENCY } from '../domain/checkout.js';
import { Order } from '../domain/order.js';
import { STORE_NAME } from '../domain/order-document.js';
import {
  STOREFRONT_BASE_URL,
  buildOrderNotification,
} from '../domain/order-notification.js';

/** Tells the store owner, by email, about every order placed on the storefront. */
@Injectable()
export class OrderNotificationsService {
  private readonly logger = new Logger(OrderNotificationsService.name);

  constructor(
    private readonly mailer: Mailer,
    private readonly settings: SettingsService,
    @Inject(STOREFRONT_BASE_URL) private readonly baseUrl: string,
  ) {}

  /**
   * Sends the notice, or does nothing when there is no email provider or the owner has not set an address.
   * Never throws: by now the order (and possibly a payment) already exists, so a mail problem is only logged.
   */
  public async tryNotify(order: Order): Promise<void> {
    try {
      if (!this.mailer.enabled) {
        return;
      }
      const to = await this.settings.orderNotificationEmails();
      if (!to.length) {
        return;
      }
      await this.mailer.send({
        to,
        ...buildOrderNotification({
          order,
          storeName: STORE_NAME,
          currency: STORE_CURRENCY,
          baseUrl: this.baseUrl,
        }),
      });
    } catch (error) {
      this.logger.error(
        `Could not send the notice of order ${order.number}: ${String(error)}`,
      );
    }
  }
}
