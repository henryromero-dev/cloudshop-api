import { beforeEach, describe, expect, it } from 'vitest';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import {
  BusinessRuleError,
  ConflictError,
  EntityNotFoundError,
} from '../../../common/errors/domain.errors.js';
import { UserRepository } from '../../auth/domain/user.repository.js';
import { PromoDiscountType } from '../domain/promo-math.js';
import {
  PayoutMethod,
  PromoCode,
  PromoCodeRepository,
  PromoRedemption,
  PromoRedemptionRepository,
  Promoter,
  PromoterPayoutRepository,
  PromoterRepository,
  RedemptionStatus,
} from '../domain/promotion.js';
import { PromotionsService } from './promotions.service.js';

const basePromoter = (overrides: Partial<Promoter> = {}): Promoter => ({
  id: 'pr-1',
  name: 'Maria',
  email: 'maria@example.com',
  userId: 'u-promoter',
  linkedUsername: 'maria',
  defaultCommissionRate: 10,
  payoutMethod: PayoutMethod.PagoMovil,
  payoutDetails: '04141234567',
  notes: '',
  active: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  createdBy: 'admin',
  updatedBy: 'admin',
  ...overrides,
});

const baseCode = (overrides: Partial<PromoCode> = {}): PromoCode => ({
  id: 'pc-1',
  code: 'MARIA10',
  description: 'Maria promo',
  promoterId: 'pr-1',
  promoterName: 'Maria',
  discountType: PromoDiscountType.Percentage,
  discountValue: 10,
  maxDiscount: null,
  minOrderAmount: null,
  commissionRate: null,
  effectiveCommissionRate: 10,
  maxUses: null,
  maxUsesPerCustomer: null,
  usesCount: 0,
  startsAt: null,
  expiresAt: null,
  active: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  createdBy: 'admin',
  updatedBy: 'admin',
  ...overrides,
});

describe('PromotionsService', () => {
  let promoter: Promoter | null;
  let code: PromoCode | null;
  let customerUses: number;
  let approvedRows: { id: string; commissionAmount: number }[];
  let paidIds: string[];
  let service: PromotionsService;

  beforeEach(() => {
    promoter = basePromoter();
    code = baseCode();
    customerUses = 0;
    approvedRows = [];
    paidIds = [];

    const promoters = {
      findById: async () => promoter,
      findByUserId: async (userId: string) =>
        promoter && promoter.userId === userId ? promoter : null,
      existsByUserId: async (userId: string) =>
        Boolean(promoter && promoter.userId === userId),
    } as unknown as PromoterRepository;

    const codes = {
      findByCode: async (raw: string) =>
        code && code.code === raw.toUpperCase() ? code : null,
      findById: async () => code,
      incrementUsesIfAvailable: async () => true,
      incrementUses: async () => undefined,
      decrementUses: async () => undefined,
    } as unknown as PromoCodeRepository;

    const redemptions = {
      countActiveForCustomer: async () => customerUses,
      create: async (data: unknown) => data as PromoRedemption,
      lockApprovedForPayout: async () => approvedRows,
      markPaid: async (ids: string[]) => {
        paidIds.push(...ids);
      },
    } as unknown as PromoRedemptionRepository;

    const payouts = {
      create: async (data: {
        promoterId: string;
        amount: number;
        method: PayoutMethod;
        reference: string;
        notes: string;
        paidAt: Date;
      }) => ({
        id: 'pay-1',
        promoterName: 'Maria',
        redemptionsCount: 0,
        createdAt: data.paidAt,
        updatedAt: data.paidAt,
        createdBy: 'admin',
        updatedBy: 'admin',
        ...data,
      }),
    } as unknown as PromoterPayoutRepository;

    const users = {
      findByLogin: async (login: string) =>
        login === 'maria'
          ? { id: 'u-promoter', username: 'maria', email: 'maria@example.com' }
          : null,
    } as unknown as UserRepository;

    const unitOfWork: UnitOfWork = {
      run: async <T>(work: () => Promise<T>) => work(),
    };

    service = new PromotionsService(
      promoters,
      codes,
      redemptions,
      payouts,
      users,
      unitOfWork,
    );
  });

  it('evaluates an active promoter code and computes discount + commission rate', async () => {
    const applied = await service.evaluateForCheckout({
      code: ' maria10 ',
      itemTotal: 100,
      userId: 'u-buyer',
      customerEmail: 'buyer@example.com',
    });

    expect(applied).toMatchObject({
      promoCodeId: 'pc-1',
      code: 'MARIA10',
      discountAmount: 10,
      promoterId: 'pr-1',
      commissionRate: 10,
    });
  });

  it('blocks self-referral by user id or email', async () => {
    await expect(
      service.evaluateForCheckout({
        code: 'MARIA10',
        itemTotal: 100,
        userId: 'u-promoter',
        customerEmail: 'other@example.com',
      }),
    ).rejects.toMatchObject({ code: 'promo_self_referral' });

    await expect(
      service.evaluateForCheckout({
        code: 'MARIA10',
        itemTotal: 100,
        userId: null,
        customerEmail: 'MARIA@example.com',
      }),
    ).rejects.toMatchObject({ code: 'promo_self_referral' });
  });

  it('enforces inactive, dates, minimum order, global limit and per-customer limit', async () => {
    code = baseCode({ active: false });
    await expect(
      service.evaluateForCheckout({ code: 'MARIA10', itemTotal: 100 }),
    ).rejects.toMatchObject({ code: 'promo_code_inactive' });

    code = baseCode({ startsAt: new Date(Date.now() + 60_000) });
    await expect(
      service.evaluateForCheckout({ code: 'MARIA10', itemTotal: 100 }),
    ).rejects.toMatchObject({ code: 'promo_code_not_started' });

    code = baseCode({ expiresAt: new Date(Date.now() - 60_000) });
    await expect(
      service.evaluateForCheckout({ code: 'MARIA10', itemTotal: 100 }),
    ).rejects.toMatchObject({ code: 'promo_code_expired' });

    code = baseCode({ minOrderAmount: 120 });
    await expect(
      service.evaluateForCheckout({ code: 'MARIA10', itemTotal: 100 }),
    ).rejects.toMatchObject({ code: 'promo_code_min_order' });

    code = baseCode({ maxUses: 5, usesCount: 5 });
    await expect(
      service.evaluateForCheckout({ code: 'MARIA10', itemTotal: 100 }),
    ).rejects.toMatchObject({ code: 'promo_code_limit_reached' });

    code = baseCode({ maxUsesPerCustomer: 1 });
    customerUses = 1;
    await expect(
      service.evaluateForCheckout({
        code: 'MARIA10',
        itemTotal: 100,
        customerEmail: 'buyer@example.com',
      }),
    ).rejects.toMatchObject({ code: 'promo_code_customer_limit_reached' });
  });

  it('batches approved redemptions into a single payout in integer cents', async () => {
    approvedRows = [
      { id: 'r-1', commissionAmount: 8.5 },
      { id: 'r-2', commissionAmount: 4.25 },
    ];

    const payout = await service.createPayout(
      {
        promoterId: 'pr-1',
        method: PayoutMethod.Binance,
        reference: 'BIN-999',
      },
      'admin',
    );

    expect(payout.amount).toBe(12.75);
    expect(payout.redemptionsCount).toBe(2);
    expect(paidIds).toEqual(['r-1', 'r-2']);
  });

  it('rejects payouts when no approved commissions exist or selection mismatches', async () => {
    await expect(
      service.createPayout(
        { promoterId: 'pr-1', method: PayoutMethod.PayPal },
        'admin',
      ),
    ).rejects.toMatchObject({ code: 'no_approved_commissions' });

    approvedRows = [{ id: 'r-1', commissionAmount: 5 }];
    await expect(
      service.createPayout(
        {
          promoterId: 'pr-1',
          redemptionIds: ['r-1', 'r-2'],
          method: PayoutMethod.PayPal,
        },
        'admin',
      ),
    ).rejects.toMatchObject({ code: 'invalid_payout_redemptions' });
  });

  it('rejects linking a user already linked to another promoter', async () => {
    await expect(
      service.createPromoter(
        {
          name: 'Other',
          email: 'other@example.com',
          userLogin: 'maria',
          defaultCommissionRate: 10,
          active: true,
        },
        'admin',
      ),
    ).rejects.toBeInstanceOf(ConflictError);

    await expect(
      service.createPromoter(
        {
          name: 'Unknown',
          email: 'unknown@example.com',
          userLogin: 'nobody',
          defaultCommissionRate: 10,
          active: true,
        },
        'admin',
      ),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it('returns 404 when a non-promoter asks for their dashboard', async () => {
    await expect(service.getMyDashboard('u-stranger')).rejects.toBeInstanceOf(
      EntityNotFoundError,
    );
    expect(await service.getStatusForUser('u-stranger')).toEqual({
      isPromoter: false,
    });
    expect(await service.getStatusForUser('u-promoter')).toEqual({
      isPromoter: true,
    });
  });

  it('keeps RedemptionStatus values stable', () => {
    expect(RedemptionStatus.Approved).toBe('approved');
  });
});
