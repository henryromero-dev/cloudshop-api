/**
 * Bot check for the public sign-up. The browser solves a challenge and sends the resulting token;
 * the server asks the provider whether that token is genuine.
 */
export abstract class CaptchaVerifier {
  /** False when no provider is configured: the sign-up then works without a challenge. */
  public abstract readonly enabled: boolean;

  /** Public key the browser needs to render the challenge, or `null` when the check is disabled. */
  public abstract readonly siteKey: string | null;

  /**
   * Whether the provider accepts the token. Rejects with `CaptchaUnavailableError` when the provider
   * cannot be reached, so an outage never silently lets bots through.
   */
  public abstract verify(token: string, remoteIp?: string): Promise<boolean>;
}
