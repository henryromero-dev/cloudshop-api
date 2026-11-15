import { Inject, Injectable, Logger } from '@nestjs/common';
import { Mailer } from '../../mail/domain/mailer.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { Order } from '../domain/order.js';
import { buildChatNotification } from '../domain/order-chat-notification.js';
import { STORE_NAME } from '../domain/order-document.js';
import { MessageSender, OrderMessage, shouldNotify } from '../domain/order-message.js';
import { STOREFRONT_BASE_URL } from '../domain/order-notification.js';

@Injectable()
export class OrderChatNotificationsService {
  private readonly logger = new Logger(OrderChatNotificationsService.name);

  constructor(
    private readonly mailer: Mailer,
    private readonly settings: SettingsService,
    @Inject(STOREFRONT_BASE_URL) private readonly baseUrl: string,
  ) {}

  /**
   * Tells the other side that a message arrived. `previousAt` is when the same side last wrote, so a back and forth
   * does not become one email per line. Never throws: the message is already saved, a mail problem is only logged.
   */
  public async tryNotify(order: Order, message: OrderMessage, previousAt: Date | null): Promise<void> {
    try {
      if (message.sender === MessageSender.System || !this.mailer.enabled || !shouldNotify(previousAt, message.createdAt)) {
        return;
      }
      const to =
        message.sender === MessageSender.Customer
          ? await this.settings.orderNotificationEmails()
          : [order.shipping?.details.email].filter((email): email is string => !!email);
      if (!to.length) {
        return;
      }
      await this.mailer.send({
        to,
        ...buildChatNotification({
          order,
          from: message.sender,
          body: message.body,
          hasAttachment: message.attachmentKey !== null,
          storeName: STORE_NAME,
          baseUrl: this.baseUrl,
        }),
      });
    } catch (error) {
      this.logger.error(`Could not send the chat notice of order ${order.number}: ${String(error)}`);
    }
  }
}
