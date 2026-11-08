import { CheckoutIntent, NewCheckoutIntent } from './checkout.js';

export abstract class CheckoutIntentRepository {
  public abstract create(intent: NewCheckoutIntent): Promise<CheckoutIntent>;
  public abstract findByProviderOrderId(
    providerOrderId: string,
  ): Promise<CheckoutIntent | null>;
  /**
   * Atomically moves `created` -> `capturing`. Returns `false` when someone else already claimed it,
   * which is what makes concurrent capture requests safe. A claim abandoned for too long (the process died
   * mid-capture) can be taken over: the PayPal capture itself is idempotent, so retrying is safe.
   */
  public abstract claim(id: string): Promise<boolean>;
  public abstract release(id: string): Promise<void>;
  public abstract fail(id: string): Promise<void>;
  public abstract complete(id: string, orderId: string): Promise<void>;
}
