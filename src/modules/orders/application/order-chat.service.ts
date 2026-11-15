import { Injectable, Logger } from '@nestjs/common';
import { Page, PageRequest } from '../../../common/domain/page.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { FileStorage } from '../../media/domain/file-storage.js';
import { ImageProcessor } from '../../media/domain/image-processor.js';
import { Order, OrderRepository } from '../domain/order.js';
import {
  CHAT_IMAGE_MAX_SIDE_PX,
  ChatAvailability,
  InboxThread,
  MessageSender,
  OrderMessage,
  OrderMessageRepository,
  UnreadByOrder,
  chatAvailability,
  newChatAttachmentKey,
} from '../domain/order-message.js';
import { OrderChatNotificationsService } from './order-chat-notifications.service.js';

export interface MessageDraft {
  body?: string;
  image?: Buffer;
}

export interface ChatMessage {
  id: string;
  orderId: string;
  sender: MessageSender;
  body: string;
  hasAttachment: boolean;
  createdAt: Date;
  readAt: Date | null;
}

export interface Conversation {
  /** Whether anyone can still write: false once the order is delivered or cancelled. */
  open: boolean;
  messages: ChatMessage[];
}

const toChatMessage = (message: OrderMessage): ChatMessage => ({
  id: message.id,
  orderId: message.orderId,
  sender: message.sender,
  body: message.body,
  hasAttachment: message.attachmentKey !== null,
  createdAt: message.createdAt,
  readAt: message.readAt,
});

/**
 * The conversation between a customer and the store about one order. Only orders placed while signed in have one,
 * and it can only be written to while the order is neither delivered nor cancelled. Pictures (a payment receipt, a
 * photo of a defect) are private: they are only read back through here, by the order's owner or an admin.
 */
@Injectable()
export class OrderChatService {
  private readonly logger = new Logger(OrderChatService.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly messages: OrderMessageRepository,
    private readonly storage: FileStorage,
    private readonly images: ImageProcessor,
    private readonly notifications: OrderChatNotificationsService,
  ) {}

  public async conversationForCustomer(orderId: string, user: AuthenticatedUser): Promise<Conversation> {
    return this.conversationOf(await this.ownedOrder(orderId, user));
  }

  public async conversationForAdmin(orderId: string): Promise<Conversation> {
    return this.conversationOf(await this.order(orderId));
  }

  public async sendAsCustomer(orderId: string, user: AuthenticatedUser, draft: MessageDraft): Promise<ChatMessage> {
    return this.send(await this.ownedOrder(orderId, user), MessageSender.Customer, draft);
  }

  public async sendAsAdmin(orderId: string, draft: MessageDraft): Promise<ChatMessage> {
    return this.send(await this.order(orderId), MessageSender.Admin, draft);
  }

  public async markReadAsCustomer(orderId: string, user: AuthenticatedUser): Promise<{ read: number }> {
    const order = await this.ownedOrder(orderId, user);
    return { read: await this.messages.markRead(order.id, [MessageSender.Admin, MessageSender.System]) };
  }

  public async markReadAsAdmin(orderId: string): Promise<{ read: number }> {
    const order = await this.order(orderId);
    return { read: await this.messages.markRead(order.id, [MessageSender.Customer]) };
  }

  public async attachmentForCustomer(orderId: string, messageId: string, user: AuthenticatedUser): Promise<Buffer> {
    return this.attachment(await this.ownedOrder(orderId, user), messageId);
  }

  public async attachmentForAdmin(orderId: string, messageId: string): Promise<Buffer> {
    return this.attachment(await this.order(orderId), messageId);
  }

  public unreadForCustomer(user: AuthenticatedUser): Promise<UnreadByOrder[]> {
    return this.messages.unreadForUser(user.id);
  }

  public inbox(request: PageRequest): Promise<Page<InboxThread>> {
    return this.messages.inbox(request);
  }

  public async unreadThreads(): Promise<{ threads: number }> {
    return { threads: await this.messages.unreadThreads() };
  }

  /**
   * Leaves a note in the conversation when the order changes status, so the chat doubles as its follow-up. It is a
   * side effect of a change that already happened, so it never fails the caller. Guest orders have no conversation.
   */
  public async tryPostStatusChange(order: Order): Promise<void> {
    try {
      if (chatAvailability(order) === ChatAvailability.Unavailable) {
        return;
      }
      await this.messages.create({
        orderId: order.id,
        sender: MessageSender.System,
        body: order.status,
        attachmentKey: null,
      });
    } catch (error) {
      this.logger.error(`Could not note the status of order ${order.number} in its chat: ${String(error)}`);
    }
  }

  private async conversationOf(order: Order): Promise<Conversation> {
    const messages = await this.messages.listByOrder(order.id);
    return { open: chatAvailability(order) === ChatAvailability.Open, messages: messages.map(toChatMessage) };
  }

  private async send(
    order: Order,
    sender: typeof MessageSender.Customer | typeof MessageSender.Admin,
    draft: MessageDraft,
  ): Promise<ChatMessage> {
    this.requireOpen(order);
    const body = (draft.body ?? '').trim();
    if (!body && !draft.image) {
      throw new BusinessRuleError('Write a message or attach a picture', 'message_empty');
    }

    const attachmentKey = draft.image ? await this.storeImage(order.id, draft.image) : null;
    try {
      const previous = await this.messages.lastBySender(order.id, sender);
      const message = await this.messages.create({ orderId: order.id, sender, body, attachmentKey });
      // After the message is saved, and not awaited: the sender must not wait for the mail provider.
      void this.notifications.tryNotify(order, message, previous?.createdAt ?? null);
      return toChatMessage(message);
    } catch (error) {
      if (attachmentKey) {
        await this.storage.remove(attachmentKey).catch(() => undefined);
      }
      throw error;
    }
  }

  private requireOpen(order: Order): void {
    const availability = chatAvailability(order);
    if (availability === ChatAvailability.Unavailable) {
      throw new BusinessRuleError('Only orders placed while signed in have a chat', 'chat_unavailable');
    }
    if (availability === ChatAvailability.Closed) {
      throw new BusinessRuleError('The order is closed, so its chat is read-only', 'chat_closed');
    }
  }

  private async storeImage(orderId: string, image: Buffer): Promise<string> {
    const normalized = await this.images.normalize(image, CHAT_IMAGE_MAX_SIDE_PX);
    const key = newChatAttachmentKey(orderId);
    await this.storage.write(key, normalized);
    return key;
  }

  private async attachment(order: Order, messageId: string): Promise<Buffer> {
    const message = await this.messages.findById(order.id, messageId);
    const data = message?.attachmentKey ? await this.storage.read(message.attachmentKey) : null;
    if (!data) {
      throw new EntityNotFoundError('Attachment', messageId);
    }
    return data;
  }

  /** Someone else's order is reported as not found, like everywhere else, so its existence is not revealed. */
  private async ownedOrder(orderId: string, user: AuthenticatedUser): Promise<Order> {
    const order = await this.order(orderId);
    if (order.userId !== user.id) {
      throw new EntityNotFoundError('Order', orderId);
    }
    return order;
  }

  private async order(orderId: string): Promise<Order> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw new EntityNotFoundError('Order', orderId);
    }
    return order;
  }
}
