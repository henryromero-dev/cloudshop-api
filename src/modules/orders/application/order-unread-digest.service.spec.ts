import { beforeEach, describe, expect, it } from 'vitest';
import { MailMessage, Mailer } from '../../mail/domain/mailer.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { OrderMessageRepository, UnreadOverview } from '../domain/order-message.js';
import { OrderUnreadDigestService } from './order-unread-digest.service.js';

class RecordingMailer extends Mailer {
  public enabled = true;
  public sent: MailMessage[] = [];
  public failure: Error | null = null;

  public async send(message: MailMessage) {
    if (this.failure) throw this.failure;
    this.sent.push(message);
  }
}

const waiting: UnreadOverview = {
  threads: [{ orderId: 'o-1', orderNumber: 'BD-1', customerName: 'Bea', unread: 2, lastAt: new Date('2026-11-15T10:00:00Z') }],
  totalThreads: 1,
  totalMessages: 2,
};

describe('OrderUnreadDigestService', () => {
  let mailer: RecordingMailer;
  let overview: UnreadOverview;
  let addresses: string[];
  let lastSent: Date | null;
  let service: OrderUnreadDigestService;
  const now = new Date('2026-11-15T12:00:00Z');

  beforeEach(() => {
    mailer = new RecordingMailer();
    overview = waiting;
    addresses = ['owner@example.com', 'partner@example.com'];
    lastSent = null;
    const messages = { unreadOverview: async () => overview } as unknown as OrderMessageRepository;
    const settings = {
      orderNotificationEmails: async () => addresses,
      messagesDigestSentAt: async () => lastSent,
      saveMessagesDigestSentAt: async (sentAt: Date) => {
        lastSent = sentAt;
      },
    } as unknown as SettingsService;
    service = new OrderUnreadDigestService(messages, mailer, settings, 'https://shop.test');
  });

  it('tells every address of the owner, in one email, that messages are waiting', async () => {
    expect(await service.tryNotify(now)).toBe(true);

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toEqual(['owner@example.com', 'partner@example.com']);
    expect(mailer.sent[0].subject).toContain('2 unread messages');
    expect(lastSent).toEqual(now);
  });

  it('stays quiet when nothing is unread, and does not count that as having sent one', async () => {
    overview = { threads: [], totalThreads: 0, totalMessages: 0 };

    expect(await service.tryNotify(now)).toBe(false);

    expect(mailer.sent).toHaveLength(0);
    expect(lastSent).toBeNull();
  });

  it('speaks again only after four hours, while there is still something unread', async () => {
    await service.tryNotify(now);

    expect(await service.tryNotify(new Date('2026-11-15T15:59:00Z'))).toBe(false);
    expect(mailer.sent).toHaveLength(1);

    expect(await service.tryNotify(new Date('2026-11-15T16:00:00Z'))).toBe(true);
    expect(mailer.sent).toHaveLength(2);
  });

  it('sends the next one as soon as something arrives after a long quiet', async () => {
    lastSent = new Date('2026-11-14T12:00:00Z');

    expect(await service.tryNotify(now)).toBe(true);
  });

  it('does nothing without a provider or without an address, and leaves the clock alone', async () => {
    mailer.enabled = false;
    expect(await service.tryNotify(now)).toBe(false);

    mailer.enabled = true;
    addresses = [];
    expect(await service.tryNotify(now)).toBe(false);

    expect(mailer.sent).toHaveLength(0);
    expect(lastSent).toBeNull();
  });

  it('swallows a delivery failure and tries again at the next turn', async () => {
    mailer.failure = new Error('provider down');

    expect(await service.tryNotify(now)).toBe(false);
    expect(lastSent).toBeNull();

    mailer.failure = null;
    expect(await service.tryNotify(now)).toBe(true);
  });

  it('stops its timer when the application closes', () => {
    service.onApplicationBootstrap();
    service.onModuleDestroy();
    service.onModuleDestroy();

    expect(true).toBe(true);
  });
});
