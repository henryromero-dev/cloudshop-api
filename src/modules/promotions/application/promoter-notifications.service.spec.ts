import { describe, expect, it } from 'vitest';
import { MailMessage, Mailer } from '../../mail/domain/mailer.js';
import { PayoutMethod } from '../domain/promotion.js';
import { PromoterNotificationsService } from './promoter-notifications.service.js';

describe('PromoterNotificationsService', () => {
  const createMailer = (enabled: boolean, failure?: Error) => {
    const sent: MailMessage[] = [];
    const mailer = {
      enabled,
      send: async (message: MailMessage) => {
        if (failure) throw failure;
        sent.push(message);
      },
    } as unknown as Mailer;
    return { mailer, sent };
  };

  it('sends commission and payout notices with escaped HTML and link to /referrals', async () => {
    const { mailer, sent } = createMailer(true);
    const service = new PromoterNotificationsService(
      mailer,
      'https://baddies.test/',
    );

    await service.tryNotifyNewCommission({
      promoterEmail: 'maria@example.com',
      promoterName: 'María <Admin>',
      code: 'MARIA10',
      orderNumber: 'BD-1001',
      commissionableAmount: 90,
      commissionRate: 15,
      commissionAmount: 13.5,
    });

    await service.tryNotifyPayout({
      promoterEmail: 'maria@example.com',
      promoterName: 'María',
      amount: 40.5,
      method: PayoutMethod.Binance,
      reference: 'BIN-999',
      redemptionsCount: 3,
      notes: 'December payout',
    });

    expect(sent).toHaveLength(2);
    expect(sent[0].to).toBe('maria@example.com');
    expect(sent[0].subject).toContain('$13.50');
    expect(sent[0].html).toContain('&lt;Admin&gt;');
    expect(sent[0].html).toContain('https://baddies.test/referrals');

    expect(sent[1].subject).toContain('$40.50');
    expect(sent[1].text).toContain('Reference: BIN-999');
    expect(sent[1].text).toContain('Sales included: 3');
  });

  it('does nothing when mailer is disabled and swallows delivery failures', async () => {
    const disabled = createMailer(false);
    const disabledService = new PromoterNotificationsService(
      disabled.mailer,
      'https://baddies.test',
    );
    await disabledService.tryNotifyPayout({
      promoterEmail: 'maria@example.com',
      promoterName: 'María',
      amount: 10,
      method: PayoutMethod.PayPal,
      reference: '',
      redemptionsCount: 1,
      notes: '',
    });
    expect(disabled.sent).toHaveLength(0);

    const failing = createMailer(true, new Error('Brevo down'));
    const failingService = new PromoterNotificationsService(
      failing.mailer,
      'https://baddies.test',
    );
    await expect(
      failingService.tryNotifyNewCommission({
        promoterEmail: 'maria@example.com',
        promoterName: 'María',
        code: 'MARIA10',
        orderNumber: 'BD-1002',
        commissionableAmount: 50,
        commissionRate: 10,
        commissionAmount: 5,
      }),
    ).resolves.toBeUndefined();
  });
});
