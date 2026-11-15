import { beforeEach, describe, expect, it } from 'vitest';
import { MailDeliveryError } from '../../../common/errors/domain.errors.js';
import { MailMessage, Mailer } from '../../mail/domain/mailer.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { Order } from '../domain/order.js';
import { MessageSender, OrderMessage } from '../domain/order-message.js';
import { OrderChatNotificationsService } from './order-chat-notifications.service.js';

class RecordingMailer extends Mailer {
  public enabled = true;
  public sent: MailMessage[] = [];
  public failure: Error | null = null;

  public async send(message: MailMessage) {
    if (this.failure) throw this.failure;
    this.sent.push(message);
  }
}

const settingsWith = (email: string | null) => ({ orderNotificationEmails: async () => (email ? email.split(',') : []) }) as unknown as SettingsService;

const order = {
  id: 'o-1',
  number: 'BD-1',
  shipping: { cost: 0, details: { firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com' } },
} as unknown as Order;

const messageFrom = (sender: MessageSender): OrderMessage => ({
  id: 'm-1',
  orderId: 'o-1',
  sender,
  body: 'hola',
  attachmentKey: null,
  createdAt: new Date('2026-11-15T12:00:00Z'),
  readAt: null,
});

describe('OrderChatNotificationsService', () => {
  let mailer: RecordingMailer;
  const service = (owner: string | null = 'owner@example.com') =>
    new OrderChatNotificationsService(mailer, settingsWith(owner), 'https://shop.test');

  beforeEach(() => {
    mailer = new RecordingMailer();
  });

  it('emails the owner address from the settings when the customer writes', async () => {
    await service().tryNotify(order, messageFrom(MessageSender.Customer), null);

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toEqual(['owner@example.com']);
  });

  it('emails the customer, at the address of the order, when the store replies', async () => {
    await service().tryNotify(order, messageFrom(MessageSender.Admin), null);

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toEqual(['bea@example.com']);
  });

  it('stays quiet when the same side wrote a moment ago, and speaks again after a while', async () => {
    await service().tryNotify(order, messageFrom(MessageSender.Customer), new Date('2026-11-15T11:58:00Z'));
    expect(mailer.sent).toHaveLength(0);

    await service().tryNotify(order, messageFrom(MessageSender.Customer), new Date('2026-11-15T11:30:00Z'));
    expect(mailer.sent).toHaveLength(1);
  });

  it('never emails about a note from the system', async () => {
    await service().tryNotify(order, messageFrom(MessageSender.System), null);
    expect(mailer.sent).toHaveLength(0);
  });

  it('does nothing without a provider, without an owner address, or without an address for the customer', async () => {
    mailer.enabled = false;
    await service().tryNotify(order, messageFrom(MessageSender.Customer), null);

    mailer.enabled = true;
    await service(null).tryNotify(order, messageFrom(MessageSender.Customer), null);
    await service().tryNotify({ ...order, shipping: null } as unknown as Order, messageFrom(MessageSender.Admin), null);

    expect(mailer.sent).toHaveLength(0);
  });

  it('swallows a delivery failure so the message is never affected', async () => {
    mailer.failure = new MailDeliveryError('Brevo refused the email (401)');

    await expect(service().tryNotify(order, messageFrom(MessageSender.Customer), null)).resolves.toBeUndefined();
  });
});
