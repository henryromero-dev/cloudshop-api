import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { PromotionsService } from '../../promotions/application/promotions.service.js';
import { Order, OrderRepository, OrderStatus } from '../domain/order.js';
import { OrderChatService } from './order-chat.service.js';
import { OrderDocumentsService } from './order-documents.service.js';

/** The customer tells the store that the order reached them. */
@Injectable()
export class OrderReceiptService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly documents: OrderDocumentsService,
    private readonly chat: OrderChatService,
    private readonly unitOfWork?: UnitOfWork,
    private readonly promotions?: PromotionsService,
  ) {}

  /**
   * Moves a shipped order to delivered. Only the account that placed it can do it, and only once it was sent: an
   * order nobody shipped cannot have been received. Delivered is final, so this is what opens reviews for its products.
   */
  public async markReceived(orderId: string, user: AuthenticatedUser): Promise<Order> {
    const order = await this.orders.findById(orderId);
    if (!order || order.userId !== user.id) {
      throw new EntityNotFoundError('Order', orderId);
    }
    if (order.status === OrderStatus.Delivered) {
      return order;
    }
    if (order.status !== OrderStatus.Shipped) {
      throw new BusinessRuleError('Only an order that was shipped can be marked as received', 'order_not_shipped');
    }
    const transition = async () => {
      const changed = await this.orders.markDelivered(order.id, user.username);
      if (changed && this.promotions) {
        await this.promotions.approveForOrder(order.id, user.username);
      }
      return changed;
    };
    const changed = this.unitOfWork
      ? await this.unitOfWork.run(transition)
      : await transition();
    const current = await this.orders.findById(order.id);
    if (!current) {
      throw new EntityNotFoundError('Order', orderId);
    }
    if (!changed) {
      if (current.status === OrderStatus.Delivered) {
        return current;
      }
      throw new BusinessRuleError('Only an order that was shipped can be marked as received', 'order_not_shipped');
    }
    await this.documents.tryGenerate(current);
    await this.chat.tryPostStatusChange(current);
    return current;
  }
}
