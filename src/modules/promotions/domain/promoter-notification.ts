import { STORE_NAME } from '../../../common/domain/store.js';
import { escapeHtml } from '../../mail/domain/escape-html.js';
import { PayoutMethod } from './promotion.js';

export const PROMOTIONS_STOREFRONT_URL = Symbol('PROMOTIONS_STOREFRONT_URL');

export interface PromoterEmailContent {
  subject: string;
  text: string;
  html: string;
}

const METHOD_LABELS: Record<PayoutMethod, string> = {
  pago_movil: 'Pago Móvil',
  binance: 'Binance',
  paypal: 'PayPal',
  other: 'Other',
};

const formatUsd = (amount: number): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    amount,
  );

export function buildNewCommissionEmail(input: {
  promoterName: string;
  code: string;
  orderNumber: string;
  commissionableAmount: number;
  commissionRate: number;
  commissionAmount: number;
  baseUrl: string;
}): PromoterEmailContent {
  const link = `${input.baseUrl.replace(/\/$/, '')}/referrals`;
  const earned = formatUsd(input.commissionAmount);
  const sale = formatUsd(input.commissionableAmount);
  const subject = `${STORE_NAME}: new commission ${earned} (${input.code})`;

  const text = [
    `Hi ${input.promoterName},`,
    '',
    `Someone just completed an order using your promo code ${input.code}!`,
    `Order: ${input.orderNumber}`,
    `Eligible sale: ${sale}`,
    `Commission (${input.commissionRate}%): ${earned}`,
    'Status: Pending (becomes ready for payout once the order is delivered).',
    '',
    `View your referral dashboard: ${link}`,
  ].join('\n');

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto">
<h2 style="margin:0 0 8px">New commission: ${escapeHtml(earned)}</h2>
<p style="margin:0 0 16px;color:#555">Hi ${escapeHtml(input.promoterName)}, someone placed an order with your code <strong>${escapeHtml(input.code)}</strong>.</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">
<tr><td style="padding:6px 0;color:#666">Order</td><td style="padding:6px 0;text-align:right"><strong>${escapeHtml(input.orderNumber)}</strong></td></tr>
<tr><td style="padding:6px 0;color:#666">Eligible sale</td><td style="padding:6px 0;text-align:right">${escapeHtml(sale)}</td></tr>
<tr><td style="padding:6px 0;color:#666">Commission (${escapeHtml(String(input.commissionRate))}%)</td><td style="padding:6px 0;text-align:right"><strong>${escapeHtml(earned)}</strong></td></tr>
<tr><td style="padding:6px 0;color:#666">Status</td><td style="padding:6px 0;text-align:right">Pending delivery</td></tr>
</table>
<p style="margin:20px 0 0"><a href="${escapeHtml(link)}" style="background:#111;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px;display:inline-block">Open my referrals</a></p>
</div>`;

  return { subject, text, html };
}

export function buildPayoutEmail(input: {
  promoterName: string;
  amount: number;
  method: PayoutMethod;
  reference: string;
  redemptionsCount: number;
  notes: string;
  baseUrl: string;
}): PromoterEmailContent {
  const link = `${input.baseUrl.replace(/\/$/, '')}/referrals`;
  const paid = formatUsd(input.amount);
  const methodLabel = METHOD_LABELS[input.method];
  const subject = `${STORE_NAME}: payout of ${paid} registered`;

  const text = [
    `Hi ${input.promoterName},`,
    '',
    `We just registered your commission payout of ${paid}.`,
    `Method: ${methodLabel}`,
    ...(input.reference ? [`Reference: ${input.reference}`] : []),
    `Sales included: ${input.redemptionsCount}`,
    ...(input.notes ? [`Notes: ${input.notes}`] : []),
    '',
    `View your payouts: ${link}`,
  ].join('\n');

  const referenceRow = input.reference
    ? `<tr><td style="padding:6px 0;color:#666">Reference</td><td style="padding:6px 0;text-align:right"><strong>${escapeHtml(input.reference)}</strong></td></tr>`
    : '';
  const notesBlock = input.notes
    ? `<p style="margin:12px 0 0;color:#555;font-size:14px">${escapeHtml(input.notes)}</p>`
    : '';

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto">
<h2 style="margin:0 0 8px">Payout registered: ${escapeHtml(paid)}</h2>
<p style="margin:0 0 16px;color:#555">Hi ${escapeHtml(input.promoterName)}, your commission payout has been processed.</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">
<tr><td style="padding:6px 0;color:#666">Amount</td><td style="padding:6px 0;text-align:right"><strong>${escapeHtml(paid)}</strong></td></tr>
<tr><td style="padding:6px 0;color:#666">Method</td><td style="padding:6px 0;text-align:right">${escapeHtml(methodLabel)}</td></tr>
${referenceRow}
<tr><td style="padding:6px 0;color:#666">Sales included</td><td style="padding:6px 0;text-align:right">${escapeHtml(String(input.redemptionsCount))}</td></tr>
</table>
${notesBlock}
<p style="margin:20px 0 0"><a href="${escapeHtml(link)}" style="background:#111;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px;display:inline-block">View my referrals</a></p>
</div>`;

  return { subject, text, html };
}
