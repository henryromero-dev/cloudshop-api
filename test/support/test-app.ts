import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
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

export interface TestContext {
  app: INestApplication;
  gateway: FakePaymentGateway;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(): Promise<TestContext> {
  const gateway = new FakePaymentGateway();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PaymentGateway)
    .useValue(gateway)
    .compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  await app.init();

  return { app, gateway, http: () => request(app.getHttpServer()) };
}

export const shipping = {
  email: 'buyer@example.com',
  firstName: 'Bea',
  lastName: 'Buyer',
  phone: '+1 555 0000',
  address: '1 Main Street',
  city: 'Austin',
  zip: '73301',
  country: 'US',
};

let counter = 0;
export const uniqueName = (prefix: string): string => `${prefix}${Date.now().toString(36)}${counter++}`;
