import { OrderNotification, escapeHtml } from './order-notification.js';
import { UnreadOverview } from './order-message.js';

/**
 * The email that tells the owner that customer messages are waiting: how many, and which conversations, each with a
 * link to its order. Sent at most every few hours instead of once per message. Pure.
 */
export function buildUnreadDigest(context: { overview: UnreadOverview; storeName: string; baseUrl: string }): OrderNotification {
  const { overview, storeName } = context;
  const base = context.baseUrl.replace(/\/$/, '');
  const inbox = `${base}/backoffice/messages`;
  const conversations = overview.totalThreads === 1 ? '1 conversation' : `${overview.totalThreads} conversations`;
  const messages = overview.totalMessages === 1 ? '1 unread message' : `${overview.totalMessages} unread messages`;

  const subject = `${storeName}: ${messages} waiting`;
  const heading = `You have ${messages} in ${conversations}`;
  const lines = overview.threads.map((thread) => {
    const who = thread.customerName || 'A customer';
    const count = thread.unread === 1 ? '1 message' : `${thread.unread} messages`;
    return { label: `${thread.orderNumber} · ${who} · ${count}`, link: `${base}/backoffice/order/${thread.orderId}#chat` };
  });
  const more = overview.totalThreads - overview.threads.length;
  const moreText = more > 0 ? `and ${more} more` : '';
  const action = 'Open the messages';

  const text = [heading, '', ...lines.map((line) => `- ${line.label}: ${line.link}`), ...(moreText ? [moreText] : []), '', `${action}: ${inbox}`].join('\n');

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto">
<h2 style="margin:0 0 12px">${escapeHtml(heading)}</h2>
<ul style="margin:0 0 12px;padding-left:20px">
${lines.map((line) => `<li style="margin:4px 0"><a href="${escapeHtml(line.link)}" style="color:#b00f61">${escapeHtml(line.label)}</a></li>`).join('\n')}
</ul>
${moreText ? `<p style="margin:0 0 12px;color:#555">${escapeHtml(moreText)}</p>` : ''}
<p style="margin:20px 0 0"><a href="${escapeHtml(inbox)}" style="background:#111;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px;display:inline-block">${escapeHtml(action)}</a></p>
</div>`;

  return { subject, text, html };
}
