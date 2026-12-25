import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  TestContext,
  createTestApp,
  shipping,
  uniqueName,
} from './support/test-app.js';

interface Account {
  token: string;
  id: string;
  username: string;
  email: string;
}

describe('Promotions, promo codes and promoter commissions', () => {
  let ctx: TestContext;
  let admin: string;
  let variantId: string;
  let promoterUser: Account;
  let buyer: Account;

  const bearer = (token: string) => `Bearer ${token}`;
  const asAdmin = (req: import('supertest').Test) =>
    req.set('authorization', bearer(admin));
  const as = (account: Account, req: import('supertest').Test) =>
    req.set('authorization', bearer(account.token));

  const register = async (prefix: string): Promise<Account> => {
    const username = uniqueName(prefix);
    const email = `${username}@example.com`;
    const { body } = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username, password: 'secret-pass-1', email })
      .expect(201);
    return { token: body.accessToken, id: body.user.id, username, email };
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx
      .http()
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' })
      .expect(200);
    admin = login.body.accessToken;

    promoterUser = await register('prom');
    buyer = await register('buy');

    const sku = uniqueName('PR').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Promo Tee ${sku}`,
        published: true,
        freeShipping: true,
        variants: [
          {
            name: `Promo Tee ${sku}`,
            sku,
            stock: 50,
            price: 100,
            discount: 0,
            tax: 0,
            image: 'https://cdn.example.com/img.webp',
          },
        ],
      })
      .expect(201);
    variantId = body.variants[0].id;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('enforces authentication and admin roles on promotion routes', async () => {
    await ctx.http().get('/api/admin/promoters').expect(401);
    await as(buyer, ctx.http().get('/api/admin/promoters')).expect(403);
    await ctx.http().get('/api/referrals/status').expect(401);
    await ctx.http().get('/api/referrals/me').expect(401);

    const status = await as(
      buyer,
      ctx.http().get('/api/referrals/status'),
    ).expect(200);
    expect(status.body).toEqual({ isPromoter: false });
    await as(buyer, ctx.http().get('/api/referrals/me')).expect(404);
  });

  it('runs the full promoter lifecycle: code -> checkout -> pending edit -> delivery approval -> payout -> promoter dashboard', async () => {
    const { body: promoter } = await asAdmin(
      ctx.http().post('/api/admin/promoters'),
    )
      .send({
        name: 'Maria Influencer',
        email: promoterUser.email,
        userLogin: promoterUser.username,
        defaultCommissionRate: 15,
        payoutMethod: 'binance',
        payoutDetails: 'Binance ID 12345',
        active: true,
      })
      .expect(201);

    const status = await as(
      promoterUser,
      ctx.http().get('/api/referrals/status'),
    ).expect(200);
    expect(status.body).toEqual({ isPromoter: true });

    const codeText = uniqueName('MARIA').toUpperCase();
    const { body: promoCode } = await asAdmin(
      ctx.http().post('/api/admin/promo-codes'),
    )
      .send({
        code: codeText.toLowerCase(),
        description: '10% off for followers',
        promoterId: promoter.id,
        discountType: 'percentage',
        discountValue: 10,
        maxUses: 5,
        maxUsesPerCustomer: 2,
        active: true,
      })
      .expect(201);
    expect(promoCode.code).toBe(codeText);

    // Self-referral is rejected.
    const selfQuote = await as(
      promoterUser,
      ctx.http().post('/api/checkout/quote'),
    )
      .send({ items: [{ variantId, quantity: 1 }], promoCode: codeText })
      .expect(422);
    expect(selfQuote.body.code).toBe('promo_self_referral');

    // Buyer quotes and gets 10% discount.
    const quote = await as(buyer, ctx.http().post('/api/checkout/quote'))
      .send({ items: [{ variantId, quantity: 1 }], promoCode: codeText })
      .expect(200);
    expect(quote.body).toMatchObject({
      itemTotal: 100,
      promoDiscount: 10,
      total: 90,
      promo: { code: codeText, discountAmount: 10 },
    });

    // Contact order starts pending with a pending commission ($90 * 15% = $13.50).
    const { body: contactOrder } = await as(
      buyer,
      ctx.http().post('/api/checkout/orders'),
    )
      .send({
        items: [{ variantId, quantity: 1 }],
        shipping: { ...shipping, email: buyer.email },
        contactChannel: 'whatsapp',
        promoCode: codeText,
      })
      .expect(201);
    expect(contactOrder.total).toBe(90);
    expect(contactOrder.promo).toMatchObject({ code: codeText, discount: 10 });

    // Editing pending order quantity to 2 recalculates promo discount ($20) & commission ($180 * 15% = $27).
    const { body: editedOrder } = await asAdmin(
      ctx.http().put(`/api/admin/orders/${contactOrder.id}`),
    )
      .send({
        customerId: contactOrder.customerId,
        status: 'pending',
        items: [{ variantId, quantity: 2 }],
      })
      .expect(200);
    expect(editedOrder.promo.discount).toBe(20);
    expect(editedOrder.total).toBe(180);

    // Moving to paid preserves the promo discount, and moving to delivered approves the commission.
    await asAdmin(ctx.http().put(`/api/admin/orders/${contactOrder.id}`))
      .send({
        customerId: contactOrder.customerId,
        status: 'paid',
        items: [{ variantId, quantity: 2 }],
      })
      .expect(200);
    await asAdmin(ctx.http().put(`/api/admin/orders/${contactOrder.id}`))
      .send({
        customerId: contactOrder.customerId,
        status: 'delivered',
        items: [{ variantId, quantity: 2 }],
      })
      .expect(200);

    const redemptionsAfterDeliver = await asAdmin(
      ctx
        .http()
        .get(`/api/admin/promo-redemptions?promoterId=${promoter.id}`),
    ).expect(200);
    expect(redemptionsAfterDeliver.body.items[0]).toMatchObject({
      orderId: contactOrder.id,
      discountAmount: 20,
      commissionableAmount: 180,
      commissionAmount: 27,
      status: 'approved',
    });

    // PayPal 2-step checkout passes discount to gateway and approves commission when customer marks received.
    const { body: ppCreated } = await as(
      buyer,
      ctx.http().post('/api/checkout/paypal/orders'),
    )
      .send({
        items: [{ variantId, quantity: 1 }],
        shipping: { ...shipping, email: buyer.email },
        promoCode: codeText,
      })
      .expect(201);
    expect(ppCreated.amount).toBe(90);
    expect(ctx.gateway.created[ctx.gateway.created.length - 1]).toMatchObject({
      itemTotal: 100,
      discount: 10,
      total: 90,
    });

    const { body: ppOrder } = await as(
      buyer,
      ctx.http().post(`/api/checkout/paypal/orders/${ppCreated.providerOrderId}/capture`),
    ).expect(200);
    expect(ppOrder.status).toBe('paid');
    expect(ppOrder.total).toBe(90);

    await asAdmin(ctx.http().put(`/api/admin/orders/${ppOrder.id}`))
      .send({
        customerId: ppOrder.customerId,
        status: 'shipped',
        items: [{ variantId, quantity: 1 }],
      })
      .expect(200);
    await as(
      buyer,
      ctx.http().post(`/api/orders/mine/${ppOrder.id}/received`),
    ).expect(200);

    // Batch payout pays both approved commissions ($27 + $13.50 = $40.50).
    const { body: payout } = await asAdmin(
      ctx.http().post('/api/admin/promoter-payouts'),
    )
      .send({
        promoterId: promoter.id,
        method: 'binance',
        reference: 'BIN-PAY-001',
        notes: 'December settlement',
      })
      .expect(201);
    expect(payout.amount).toBe(40.5);
    expect(payout.redemptionsCount).toBe(2);

    // Second payout attempt fails because nothing approved remains.
    const secondPayout = await asAdmin(
      ctx.http().post('/api/admin/promoter-payouts'),
    )
      .send({
        promoterId: promoter.id,
        method: 'binance',
      })
      .expect(422);
    expect(secondPayout.body.code).toBe('no_approved_commissions');

    // Promoter dashboard exposes stats, redemptions and payouts WITHOUT buyer PII.
    const { body: dashboard } = await as(
      promoterUser,
      ctx.http().get('/api/referrals/me'),
    ).expect(200);
    expect(dashboard.stats).toMatchObject({
      pendingAmount: 0,
      approvedAmount: 0,
      paidAmount: 40.5,
      totalEarned: 40.5,
      totalRedemptions: 2,
    });
    expect(dashboard.payouts).toHaveLength(1);
    expect(dashboard.redemptions).toHaveLength(2);
    expect(dashboard.redemptions[0].customerEmail).toBeUndefined();
    expect(dashboard.redemptions[0].payoutReference).toBe('BIN-PAY-001');

    // Paginated promoter endpoints work server-side and preserve privacy.
    const { body: pagedRedemptions } = await as(
      promoterUser,
      ctx.http().get('/api/referrals/me/redemptions?page=1&pageSize=1&status=paid'),
    ).expect(200);
    expect(pagedRedemptions.total).toBe(2);
    expect(pagedRedemptions.items).toHaveLength(1);
    expect(pagedRedemptions.items[0].customerEmail).toBeUndefined();

    const { body: pagedPayouts } = await as(
      promoterUser,
      ctx.http().get('/api/referrals/me/payouts?page=1&pageSize=10'),
    ).expect(200);
    expect(pagedPayouts.total).toBe(1);
    expect(pagedPayouts.items).toHaveLength(1);
  });

  it('restores usesCount when a promo order is cancelled and guards zero-total gateway payments', async () => {
    const codeText = uniqueName('FREE').toUpperCase();
    const { body: freeCode } = await asAdmin(
      ctx.http().post('/api/admin/promo-codes'),
    )
      .send({
        code: codeText,
        discountType: 'percentage',
        discountValue: 100,
        maxUses: 1,
        active: true,
      })
      .expect(201);

    // Zero-total order is refused for PayPal.
    const ppFail = await ctx
      .http()
      .post('/api/checkout/paypal/orders')
      .send({
        items: [{ variantId, quantity: 1 }],
        shipping,
        promoCode: codeText,
      })
      .expect(422);
    expect(ppFail.body.code).toBe('zero_total_not_payable');

    // Contact order succeeds and consumes the single use.
    const { body: order } = await ctx
      .http()
      .post('/api/checkout/orders')
      .send({
        items: [{ variantId, quantity: 1 }],
        shipping,
        contactChannel: 'email',
        promoCode: codeText,
      })
      .expect(201);
    expect(order.total).toBe(0);

    // Second use is blocked while active.
    const blocked = await ctx
      .http()
      .post('/api/checkout/quote')
      .send({ items: [{ variantId, quantity: 1 }], promoCode: codeText })
      .expect(422);
    expect(blocked.body.code).toBe('promo_code_limit_reached');

    // Cancelling the order restores the use so the code works again.
    await asAdmin(ctx.http().put(`/api/admin/orders/${order.id}`))
      .send({
        customerId: order.customerId,
        status: 'cancelled',
        items: [{ variantId, quantity: 1 }],
      })
      .expect(200);

    const afterCancel = await asAdmin(
      ctx.http().get(`/api/admin/promo-codes/${freeCode.id}`),
    ).expect(200);
    expect(afterCancel.body.usesCount).toBe(0);
  });

  it('emails promoters on new commission and payout, and tracks ?ref= clicks vs conversions in analytics', async () => {
    ctx.mailer.reset();
    ctx.mailer.enabled = true;

    const { body: promoter } = await asAdmin(
      ctx.http().post('/api/admin/promoters'),
    )
      .send({
        name: 'Carlos Creator',
        email: `${uniqueName('carlos')}@example.com`,
        defaultCommissionRate: 12,
        payoutMethod: 'paypal',
        active: true,
      })
      .expect(201);

    const codeText = uniqueName('CARLOS').toUpperCase();
    await asAdmin(ctx.http().post('/api/admin/promo-codes'))
      .send({
        code: codeText,
        description: '10% off with Carlos',
        promoterId: promoter.id,
        discountType: 'percentage',
        discountValue: 10,
        active: true,
      })
      .expect(201);

    // Record 2 referral clicks from a real browser user-agent.
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36';
    await ctx
      .http()
      .post('/api/analytics/hit')
      .set('user-agent', ua)
      .send({ path: '/shop', referralCode: codeText.toLowerCase() })
      .expect(204);
    await ctx
      .http()
      .post('/api/analytics/hit')
      .set('user-agent', ua)
      .send({ path: '/', referralCode: codeText })
      .expect(204);

    // Buyer places an order with that code -> triggers commission email to promoter.
    const { body: order } = await as(
      buyer,
      ctx.http().post('/api/checkout/orders'),
    )
      .send({
        items: [{ variantId, quantity: 1 }],
        shipping: { ...shipping, email: buyer.email },
        contactChannel: 'email',
        promoCode: codeText,
      })
      .expect(201);

    // Deliver and register payout -> triggers payout email to promoter.
    await asAdmin(ctx.http().put(`/api/admin/orders/${order.id}`))
      .send({
        customerId: order.customerId,
        status: 'delivered',
        items: [{ variantId, quantity: 1 }],
      })
      .expect(200);
    await asAdmin(ctx.http().post('/api/admin/promoter-payouts'))
      .send({
        promoterId: promoter.id,
        method: 'paypal',
        reference: 'PP-SETTLE-1',
      })
      .expect(201);

    // Wait one tick for fire-and-forget notification promises.
    await new Promise((resolve) => setTimeout(resolve, 50));

    const promoterEmails = ctx.mailer.sent.filter((m) => m.to === promoter.email);
    expect(promoterEmails).toHaveLength(2);
    expect(promoterEmails[0].subject).toContain(codeText);
    expect(promoterEmails[1].text).toContain('PP-SETTLE-1');

    // Analytics summary reports clicks, unique visitors, and conversions for the code.
    const analytics = await asAdmin(
      ctx.http().get('/api/admin/analytics?days=7'),
    ).expect(200);
    const metric = (analytics.body.referralClicks as { code: string; clicks: number; uniqueVisitors: number; conversions: number }[])
      .find((entry) => entry.code === codeText);
    expect(metric).toEqual({
      code: codeText,
      clicks: 2,
      uniqueVisitors: 1,
      conversions: 1,
    });

    ctx.mailer.reset();
  });
});
