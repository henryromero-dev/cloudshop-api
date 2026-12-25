import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { MailMessage, Mailer } from '../../src/modules/mail/domain/mailer.js';
import { CaptchaVerifier } from '../../src/modules/auth/domain/captcha-verifier.js';
import { TextCaptcha, TextChallenge } from '../../src/modules/auth/domain/text-captcha.js';
import {
  BinanceCheckout,
  BinanceOrderRequest,
  BinanceOrderState,
  BinancePayGateway,
} from '../../src/modules/orders/domain/binance-pay-gateway.js';
import { ExchangeRate, ExchangeRateGateway } from '../../src/modules/orders/domain/exchange-rate.js';
import { MrwAgency, MrwAgencyGateway } from '../../src/modules/reference-data/domain/mrw-agency.js';
import {
  CapturedPayment,
  CreatedPayment,
  PaymentGateway,
  PaymentRequest,
} from '../../src/modules/orders/domain/payment-gateway.js';

/**
 * Stand-in for PayPal: records what the server asks for and returns whatever the test scripts.
 */
export class FakePaymentGateway extends PaymentGateway {
  public created: PaymentRequest[] = [];
  public captureCalls = 0;
  public captureOverride: Partial<CapturedPayment> = {};
  private counter = 0;

  public async createPayment(request: PaymentRequest): Promise<CreatedPayment> {
    this.created.push(request);
    this.counter += 1;
    return { providerOrderId: `FAKE-PP-${Date.now()}-${this.counter}` };
  }

  public async capturePayment(providerOrderId: string): Promise<CapturedPayment> {
    this.captureCalls += 1;
    const request = this.created[this.created.length - 1];
    return {
      providerOrderId,
      transactionId: `TX-${providerOrderId}`,
      status: 'completed',
      amount: request.total,
      currency: request.currency,
      payerEmail: 'payer@example.com',
      ...this.captureOverride,
    };
  }
}

/**
 * Stand-in for Binance Pay: remembers the orders the server opens and lets a test decide what Binance answers.
 */
export class FakeBinancePayGateway extends BinancePayGateway {
  public enabled = false;
  public created: BinanceOrderRequest[] = [];
  public states = new Map<string, Partial<BinanceOrderState>>();

  public async createOrder(request: BinanceOrderRequest): Promise<BinanceCheckout> {
    this.created.push(request);
    return { prepayId: `PREPAY-${request.merchantTradeNo}`, checkoutUrl: `https://pay.binance.test/${request.merchantTradeNo}` };
  }

  public async queryOrder(merchantTradeNo: string): Promise<BinanceOrderState> {
    const request = this.created.find((item) => item.merchantTradeNo === merchantTradeNo);
    return {
      status: 'pending',
      amount: request?.amount ?? 0,
      currency: request?.currency ?? 'USDT',
      transactionId: `BTX-${merchantTradeNo}`,
      ...this.states.get(merchantTradeNo),
    };
  }

  /** Simulates the customer paying on Binance. */
  public pay(merchantTradeNo: string, override: Partial<BinanceOrderState> = {}): void {
    this.states.set(merchantTradeNo, { status: 'paid', ...override });
  }
}

/** Stand-in for the BCV rate source: a fixed rate a test can change, or make fail. */
export class FakeExchangeRateGateway extends ExchangeRateGateway {
  public rate = 100;
  public failure: Error | null = null;
  public calls = 0;

  public async fetchUsdRate(): Promise<ExchangeRate> {
    this.calls += 1;
    if (this.failure) throw this.failure;
    return { rate: this.rate, updatedAt: new Date('2026-11-13T12:00:00Z') };
  }
}

/**
 * Stand-in for Turnstile. Off by default so ordinary sign-ups need no token; a test switches it on and
 * decides which tokens are genuine.
 */
export class FakeCaptchaVerifier extends CaptchaVerifier {
  public enabled = false;
  public siteKey: string | null = null;
  public accepted = new Set<string>(['valid-token']);
  public lastIp: string | undefined;

  public async verify(token: string, remoteIp?: string): Promise<boolean> {
    this.lastIp = remoteIp;
    return this.accepted.has(token);
  }

  public enable(): void {
    this.enabled = true;
    this.siteKey = 'test-site-key';
  }

  public disable(): void {
    this.enabled = false;
    this.siteKey = null;
  }
}

/**
 * Stand-in for the typed-characters check. Off by default so ordinary sign-ups need no answer; a test switches it
 * on, issues a challenge and answers it (the right answer is always `ABC12`).
 */
export class FakeTextCaptcha extends TextCaptcha {
  public enabled = false;
  private readonly open = new Set<string>();
  private counter = 0;

  public issue(): TextChallenge {
    const id = `challenge-${(this.counter += 1)}`;
    this.open.add(id);
    return { id, image: 'data:image/svg+xml;base64,PHN2Zy8+' };
  }

  public verify(id: string, answer: string): boolean {
    const known = this.open.delete(id);
    return known && answer.trim().toUpperCase() === 'ABC12';
  }
}

/**
 * Stand-in for Brevo. Off by default so ordinary tests send nothing; a test turns it on, reads what was sent,
 * and can make the provider fail.
 */
export class FakeMailer extends Mailer {
  public enabled = false;
  public sent: MailMessage[] = [];
  public failure: Error | null = null;

  public async send(message: MailMessage): Promise<void> {
    if (this.failure) throw this.failure;
    this.sent.push(message);
  }

  public reset(): void {
    this.enabled = false;
    this.sent = [];
    this.failure = null;
  }
}

export class FakeMrwAgencyGateway extends MrwAgencyGateway {
  public agencies: MrwAgency[] = [
    { id: 1, code: '0101000', name: 'LOS CAOBOS', address: 'AV LIBERTADOR QUINTA MRW', state: 'Distrito Capital' },
    { id: 2, code: '1500100', name: 'CARRIZAL', address: 'KM 21 CARRETERA PANAMERICANA', state: 'Miranda' },
  ];

  public async fetchAll(): Promise<MrwAgency[]> {
    return this.agencies;
  }
}

export interface TestContext {
  app: INestApplication;
  gateway: FakePaymentGateway;
  binance: FakeBinancePayGateway;
  rates: FakeExchangeRateGateway;
  captcha: FakeCaptchaVerifier;
  textCaptcha: FakeTextCaptcha;
  mailer: FakeMailer;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(): Promise<TestContext> {
  const gateway = new FakePaymentGateway();
  const binance = new FakeBinancePayGateway();
  const rates = new FakeExchangeRateGateway();
  const captcha = new FakeCaptchaVerifier();
  const textCaptcha = new FakeTextCaptcha();
  const mailer = new FakeMailer();
  const mrwAgencies = new FakeMrwAgencyGateway();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PaymentGateway)
    .useValue(gateway)
    .overrideProvider(BinancePayGateway)
    .useValue(binance)
    .overrideProvider(ExchangeRateGateway)
    .useValue(rates)
    .overrideProvider(CaptchaVerifier)
    .useValue(captcha)
    .overrideProvider(TextCaptcha)
    .useValue(textCaptcha)
    .overrideProvider(Mailer)
    .useValue(mailer)
    .overrideProvider(MrwAgencyGateway)
    .useValue(mrwAgencies)
    .compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  await app.init();

  return { app, gateway, binance, rates, captcha, textCaptcha, mailer, http: () => request(app.getHttpServer()) };
}

export const shipping = {
  email: 'buyer@example.com',
  firstName: 'Bea',
  lastName: 'Buyer',
  phone: '+1 555 0000',
  documentId: 'V12345678',
  address: 'Av. Francisco de Miranda 10',
  city: 'Los Teques',
  state: 'Miranda',
  zip: '1201',
  country: 'VE',
};

let counter = 0;
export const uniqueName = (prefix: string): string => `${prefix}${Date.now().toString(36)}${counter++}`;
