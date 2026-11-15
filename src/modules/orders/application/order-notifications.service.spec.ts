import { beforeEach, describe, expect, it } from 'vitest';
import { MailDeliveryError } from '../../../common/errors/domain.errors.js';
import { MailMessage, Mailer } from '../../mail/domain/mailer.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { Order } from '../domain/order.js';
import { OrderNotificationsService } from './order-notifications.service.js';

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
  status: 'pending',
  items: [],
  subtotal: 10,
  discount: 0,
  tax: 0,
  total: 10,
  shipping: null,
  payment: null,
  createdAt: new Date('2026-11-04T16:30:00Z'),
} as unknown as Order;

describe('OrderNotificationsService', () => {
  let mailer: RecordingMailer;

  beforeEach(() => {
    mailer = new RecordingMailer();
  });

  it('tells every address the owner set, in the same message', async () => {
    await new OrderNotificationsService(mailer, settingsWith('owner@example.com,partner@example.com'), 'https://shop.test').tryNotify(order);

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toEqual(['owner@example.com', 'partner@example.com']);
  });

  it('emails the owner address from the settings', async () => {
    await new OrderNotificationsService(mailer, settingsWith('owner@example.com'), 'https://shop.test').tryNotify(order);

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toEqual(['owner@example.com']);
    expect(mailer.sent[0].subject).toContain('BD-1');
  });

  it('does nothing without a provider or without an owner address', async () => {
    mailer.enabled = false;
    await new OrderNotificationsService(mailer, settingsWith('owner@example.com'), 'https://shop.test').tryNotify(order);

    mailer.enabled = true;
    await new OrderNotificationsService(mailer, settingsWith(null), 'https://shop.test').tryNotify(order);

    expect(mailer.sent).toHaveLength(0);
  });

  it('swallows a delivery failure so the order is never affected', async () => {
    mailer.failure = new MailDeliveryError('Brevo refused the email (401)');

    await expect(new OrderNotificationsService(mailer, settingsWith('owner@example.com'), 'https://shop.test').tryNotify(order)).resolves.toBeUndefined();
  });
});
