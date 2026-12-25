import { Inject, Injectable, Logger } from '@nestjs/common';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { CustomerRepository } from '../../customers/domain/customer.js';
import { FileStorage } from '../../media/domain/file-storage.js';
import { CHECKOUT_POLICY } from '../domain/checkout.js';
import type { CheckoutPolicy } from '../domain/checkout.js';
import { Order, OrderRepository } from '../domain/order.js';
import {
  OrderDocumentRenderer,
  buildOrderDocument,
} from '../domain/order-document.js';

const SAFE_ORDER_NUMBER = /^[A-Za-z]{1,6}-\d{1,12}$/;

export interface OrderPdf {
  filename: string;
  data: Buffer;
}

/**
 * The PDF of an order, written to the server's disk when the order is created (and refreshed when an admin edits it).
 * The file lives at `invoices/<yyyy>/<mm>/<order number>.pdf` and its key is saved on the order.
 */
@Injectable()
export class OrderDocumentsService {
  private readonly logger = new Logger(OrderDocumentsService.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly customers: CustomerRepository,
    private readonly storage: FileStorage,
    private readonly renderer: OrderDocumentRenderer,
    @Inject(CHECKOUT_POLICY) private readonly policy: CheckoutPolicy,
  ) {}

  /**
   * Generates and stores the PDF. Never throws: by this point the order (and possibly a payment) already exists,
   * so a rendering or disk problem must not turn into a failed request. A missing PDF is rebuilt on first download.
   */
  public async tryGenerate(order: Order): Promise<void> {
    try {
      await this.generate(order);
    } catch (error) {
      this.logger.error(
        `Could not generate the PDF of order ${order.number}: ${String(error)}`,
      );
    }
  }

  /** The stored PDF of the order, generated on the spot when it does not exist yet. */
  public async read(orderId: string): Promise<OrderPdf> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw new EntityNotFoundError('Order', orderId);
    }

    const key = await this.orders.findInvoiceKey(orderId);
    const stored = key ? await this.storage.read(key) : null;
    const data = stored ?? (await this.generate(order)).data;
    return { filename: `${order.number}.pdf`, data };
  }

  private async generate(order: Order): Promise<{ key: string; data: Buffer }> {
    if (!SAFE_ORDER_NUMBER.test(order.number)) {
      throw new Error(`Unexpected order number format: ${order.number}`);
    }
    const customer = order.customerId
      ? await this.customers.findById(order.customerId)
      : null;
    const model = buildOrderDocument({
      order,
      currency: this.policy.currency,
      fallbackCustomer: customer
        ? {
            name: `${customer.firstName} ${customer.lastName}`,
            email: customer.email,
            phone: customer.phone,
            documentId: customer.documentId,
          }
        : null,
    });
    const data = await this.renderer.render(model);

    const year = order.createdAt.getUTCFullYear();
    const month = String(order.createdAt.getUTCMonth() + 1).padStart(2, '0');
    const key = `invoices/${year}/${month}/${order.number}.pdf`;
    await this.storage.write(key, data);
    await this.orders.saveInvoiceKey(order.id, key);
    return { key, data };
  }
}
