import { Order } from './order.js';
import { MessageSender } from './order-message.js';
import { OrderNotification, escapeHtml } from './order-notification.js';

const EXCERPT_LENGTH = 300;

const excerptOf = (body: string): string => {
  const text = body.trim();
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text;
};

/**
 * The email that tells one side of an order's conversation that the other side wrote: the owner when the customer
 * writes, the customer when the store replies. Pure: the same message always gives the same email.
 */
export function buildChatNotification(context: {
  order: Order;
  from: typeof MessageSender.Customer | typeof MessageSender.Admin;
  body: string;
  hasAttachment: boolean;
  storeName: string;
  baseUrl: string;
}): OrderNotification {
  const { order, from, storeName } = context;
  const base = context.baseUrl.replace(/\/$/, '');
  const toOwner = from === MessageSender.Customer;
  const link = toOwner ? `${base}/backoffice/order/${order.id}` : `${base}/orders/${order.id}`;
  const customer = order.shipping
    ? `${order.shipping.details.firstName} ${order.shipping.details.lastName}`.trim()
    : 'The customer';

  const subject = toOwner
    ? `New message on order ${order.number}`
    : `${storeName}: new reply on your order ${order.number}`;
  const heading = toOwner
    ? `${customer} wrote on order ${order.number}`
    : `${storeName} replied on your order ${order.number}`;
  const action = toOwner ? 'Reply in the back office' : 'Open your order';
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
