export interface ExchangeRate {
  /** Bolívares per US dollar. */
  rate: number;
  updatedAt: Date;
}

export abstract class ExchangeRateGateway {
  public abstract fetchUsdRate(): Promise<ExchangeRate>;
}
