/** A challenge ready to show: the browser draws `image` and sends back `id` with what the visitor typed. */
export interface TextChallenge {
  id: string;
  /** `data:` URI of the picture holding the random characters. */
  image: string;
}

/**
 * Fallback bot check for the public sign-up: the visitor reads a few distorted characters and types them.
 * It is asked for only when Turnstile cannot vouch for the visitor (not configured, blocked or down).
 * Each challenge works for one attempt only, right or wrong, so a bot cannot guess at the same picture.
 */
export abstract class TextCaptcha {
  /** False when switched off: the sign-up then never offers the characters. */
  public abstract readonly enabled: boolean;

  public abstract issue(): TextChallenge;

  /** Consumes the challenge. False when the answer is wrong, or the challenge is unknown, used or expired. */
  public abstract verify(id: string, answer: string): boolean;
}
