export interface PaymentRequest {
  /** Idempotency key: retrying the same request never creates a second payment. */
  reference: string;
  currency: string;
  description: string;
  items: { name: string; sku: string; unitPrice: number; quantity: number }[];
  itemTotal: number;
  discount?: number;
  shippingCost: number;
  total: number;
}

export interface CreatedPayment {
  providerOrderId: string;
}

export interface CapturedPayment {
  providerOrderId: string;
  transactionId: string;
  status: 'completed' | 'pending' | 'declined';
  amount: number;
  currency: string;
  payerEmail: string | null;
}

export abstract class PaymentGateway {
  public abstract createPayment(
    request: PaymentRequest,
  ): Promise<CreatedPayment>;
  public abstract capturePayment(
    providerOrderId: string,
  ): Promise<CapturedPayment>;
}
