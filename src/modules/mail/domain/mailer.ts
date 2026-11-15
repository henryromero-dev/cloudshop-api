export interface MailMessage {
  /** One address, or several: each of them gets the same message. */
  to: string | string[];
  subject: string;
  /** Plain-text version, for mail clients that do not render HTML. */
  text: string;
  html: string;
}

/** Sends transactional email on behalf of the store. */
export abstract class Mailer {
  /** False when no provider is configured: callers skip sending instead of failing. */
  public abstract readonly enabled: boolean;

  /** Rejects with `MailDeliveryError` when the provider does not accept the message. */
  public abstract send(message: MailMessage): Promise<void>;
}
