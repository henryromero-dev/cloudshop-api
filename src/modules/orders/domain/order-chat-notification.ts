import { Order } from './order.js';
import { OrderNotification, escapeHtml } from './order-notification.js';

const EXCERPT_LENGTH = 300;

const excerptOf = (body: string): string => {
  const text = body.trim();
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text;
};

/**
 * The email that tells the customer the store replied on their order. The owner is not told message by message: see
 * `buildUnreadDigest`. Pure: the same reply always gives the same email.
 */
export function buildChatNotification(context: {
  order: Order;
  body: string;
  hasAttachment: boolean;
  storeName: string;
  baseUrl: string;
}): OrderNotification {
  const { order, storeName } = context;
  const base = context.baseUrl.replace(/\/$/, '');
  const link = `${base}/orders/${order.id}`;

  const subject = `${storeName}: new reply on your order ${order.number}`;
  const heading = `${storeName} replied on your order ${order.number}`;
  const action = 'Open your order';
  const excerpt = excerptOf(context.body);
  const attachment = context.hasAttachment ? 'A picture is attached.' : '';

  const text = [heading, '', ...(excerpt ? [excerpt] : []), ...(attachment ? [attachment] : []), '', `${action}: ${link}`].join('\n');

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto">
<h2 style="margin:0 0 12px">${escapeHtml(heading)}</h2>
${excerpt ? `<blockquote style="margin:0 0 12px;padding:8px 14px;border-left:3px solid #e6177e;background:#f6f6f7;white-space:pre-wrap">${escapeHtml(excerpt)}</blockquote>` : ''}
${attachment ? `<p style="margin:0 0 12px;color:#555">${escapeHtml(attachment)}</p>` : ''}
<p style="margin:20px 0 0"><a href="${escapeHtml(link)}" style="background:#111;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px;display:inline-block">${escapeHtml(action)}</a></p>
</div>`;

  return { subject, text, html };
}
