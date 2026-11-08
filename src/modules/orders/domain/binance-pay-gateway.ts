export interface BinanceOrderRequest {
  /** Our reference, 32 letters/digits (Binance's limit). */
  merchantTradeNo: string;
  amount: number;
  currency: string;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  webhookUrl?: string;
}

export interface BinanceCheckout {
  prepayId: string;
  /** Page where the customer pays. */
  checkoutUrl: string;
}

export interface BinanceOrderState {
  /** `paid` is the only state that means the money arrived; `closed` is cancelled, expired or failed. */
  status: 'pending' | 'paid' | 'closed';
  amount: number;
  currency: string;
  transactionId: string | null;
}

/**
 * Binance Pay. The storefront redirects the customer to Binance; the server never trusts the customer or the redirect
 * and always asks Binance whether the order is paid (and for how much) before creating the order.
 */
export abstract class BinancePayGateway {
  /** False when no credentials are configured: creating an order then fails with `payment_not_configured`. */
  public abstract readonly enabled: boolean;
  public abstract createOrder(
    request: BinanceOrderRequest,
  ): Promise<BinanceCheckout>;
  public abstract queryOrder(
    merchantTradeNo: string,
  ): Promise<BinanceOrderState>;
}
