import { Inject, Injectable, Logger } from '@nestjs/common';
import { Mailer } from '../../mail/domain/mailer.js';
import { PayoutMethod } from '../domain/promotion.js';
import {
  PROMOTIONS_STOREFRONT_URL,
  buildNewCommissionEmail,
  buildPayoutEmail,
} from '../domain/promoter-notification.js';

@Injectable()
export class PromoterNotificationsService {
  private readonly logger = new Logger(PromoterNotificationsService.name);

  constructor(
    private readonly mailer: Mailer,
    @Inject(PROMOTIONS_STOREFRONT_URL) private readonly baseUrl: string,
  ) {}

  public async tryNotifyNewCommission(input: {
    promoterEmail: string;
    promoterName: string;
    code: string;
    orderNumber: string;
    commissionableAmount: number;
    commissionRate: number;
    commissionAmount: number;
  }): Promise<void> {
    try {
      if (!this.mailer.enabled || !input.promoterEmail.trim()) {
        return;
      }
      await this.mailer.send({
        to: input.promoterEmail,
        ...buildNewCommissionEmail({ ...input, baseUrl: this.baseUrl }),
      });
    } catch (error) {
      this.logger.error(
        `Could not send commission notice for order ${input.orderNumber}: ${String(error)}`,
      );
    }
  }

  public async tryNotifyPayout(input: {
    promoterEmail: string;
    promoterName: string;
    amount: number;
    method: PayoutMethod;
    reference: string;
    redemptionsCount: number;
    notes: string;
  }): Promise<void> {
    try {
      if (!this.mailer.enabled || !input.promoterEmail.trim()) {
        return;
      }
      await this.mailer.send({
        to: input.promoterEmail,
        ...buildPayoutEmail({ ...input, baseUrl: this.baseUrl }),
      });
    } catch (error) {
      this.logger.error(
        `Could not send payout notice to ${input.promoterName}: ${String(error)}`,
      );
    }
  }
}
