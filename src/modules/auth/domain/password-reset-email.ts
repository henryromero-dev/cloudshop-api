import { escapeHtml } from '../../mail/domain/escape-html.js';

export interface ResetEmail {
  subject: string;
  text: string;
  html: string;
}

/**
 * The email with the code to choose a new password. It says what to do with it, how long it lasts, and what to do if
 * it was not asked for. Pure.
 */
export function buildPasswordResetEmail(context: { code: string; minutes: number; storeName: string }): ResetEmail {
  const { code, minutes, storeName } = context;
  const subject = `${storeName}: your password reset code`;
  const heading = 'Your password reset code';
  const instructions = `Enter this code on the page where you asked to reset your password. It works for ${minutes} minutes.`;
  const ignore = 'If you did not ask for it, you can ignore this email: your password stays as it is.';

  const text = [heading, '', code, '', instructions, '', ignore].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto">
<h2 style="margin:0 0 12px">${escapeHtml(heading)}</h2>
<p style="margin:0 0 16px;font-size:32px;font-weight:bold;letter-spacing:8px;background:#f6f6f7;padding:14px 18px;border-radius:4px;display:inline-block">${escapeHtml(code)}</p>
<p style="margin:0 0 12px">${escapeHtml(instructions)}</p>
<p style="margin:0;color:#555">${escapeHtml(ignore)}</p>
</div>`;

  return { subject, text, html };
}
