import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailDeliveryError } from '../../../common/errors/domain.errors.js';
import type { Env } from '../../../config/env.js';
import { MailMessage, Mailer } from '../domain/mailer.js';

const SEND_URL = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 8_000;

/** Brevo's transactional email API. Enabled only when both its API key and the sender address are configured. */
@Injectable()
export class BrevoMailer extends Mailer {
  private readonly apiKey: string | null;
  private readonly sender: { name: string; email: string } | null;

  constructor(settings: ConfigService<Env, true>) {
    super();
    const apiKey = settings.get('BREVO_API_KEY', { infer: true });
    const email = settings.get('MAIL_FROM_EMAIL', { infer: true });
    const configured = Boolean(apiKey && email);
    this.apiKey = configured ? (apiKey as string) : null;
    this.sender = configured
      ? {
          name: settings.get('MAIL_FROM_NAME', { infer: true }),
          email: email as string,
        }
      : null;
  }

  public get enabled(): boolean {
    return this.apiKey !== null;
  }

  public async send(message: MailMessage): Promise<void> {
    if (!this.apiKey || !this.sender) {
      throw new MailDeliveryError('Email is not configured');
    }
    let response: Response;
    try {
      response = await fetch(SEND_URL, {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: this.sender,
          to: [message.to].flat().map((email) => ({ email })),
          subject: message.subject,
          htmlContent: message.html,
          textContent: message.text,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new MailDeliveryError(`Brevo could not be reached: ${String(error)}`);
    }
    if (!response.ok) {
      // Brevo explains the refusal in `message` (invalid key, unverified sender...). Never log the key or the body sent.
      const detail = await response
        .json()
        .then((body: { message?: unknown }) =>
          typeof body.message === 'string' ? body.message : '',
        )
        .catch(() => '');
      throw new MailDeliveryError(
        `Brevo refused the email (${response.status})${detail ? `: ${detail}` : ''}`,
      );
    }
  }
}
