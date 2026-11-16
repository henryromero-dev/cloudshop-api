import { randomUUID } from 'node:crypto';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { Order, OrderStatus } from './order.js';

export const MessageSender = {
  Customer: 'customer',
  Admin: 'admin',
  System: 'system',
} as const;
export type MessageSender = (typeof MessageSender)[keyof typeof MessageSender];

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_THREAD_MESSAGES = 500;
export const CHAT_IMAGE_MAX_SIDE_PX = 1600;

/** A second email about the same conversation, from the same side, is only sent after this much quiet. */
const NOTIFICATION_QUIET_PERIOD_MS = 10 * 60 * 1000;

export interface OrderMessage {
  id: string;
  orderId: string;
  sender: MessageSender;
  body: string;
  attachmentKey: string | null;
  createdAt: Date;
  readAt: Date | null;
}

export type NewOrderMessage = Pick<OrderMessage, 'orderId' | 'sender' | 'body' | 'attachmentKey'>;

export const ChatAvailability = {
  Open: 'open',
  /** The order is delivered or cancelled: the conversation stays readable but nobody can write. */
  Closed: 'closed',
  /** Only orders placed while signed in have a conversation: a guest has no account to read it from. */
  Unavailable: 'unavailable',
} as const;
export type ChatAvailability = (typeof ChatAvailability)[keyof typeof ChatAvailability];

export function chatAvailability(order: Pick<Order, 'userId' | 'status'>): ChatAvailability {
  if (!order.userId) {
    return ChatAvailability.Unavailable;
  }
  return order.status === OrderStatus.Delivered || order.status === OrderStatus.Cancelled
    ? ChatAvailability.Closed
    : ChatAvailability.Open;
}

export const newChatAttachmentKey = (orderId: string): string => `chat/${orderId}/${randomUUID()}.webp`;

export function shouldNotify(previousAt: Date | null, now: Date): boolean {
  return previousAt === null || now.getTime() - previousAt.getTime() >= NOTIFICATION_QUIET_PERIOD_MS;
}

export interface InboxThread {
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  customerName: string;
  lastMessage: { sender: MessageSender; body: string; hasAttachment: boolean; createdAt: Date };
  /** Messages from the customer the store has not read yet. */
  unread: number;
}

/** How often the owner is told that customer messages are waiting. */
export const UNREAD_DIGEST_INTERVAL_MS = 4 * 60 * 60 * 1000;
/** How often the store looks at whether that time has come. */
export const UNREAD_DIGEST_CHECK_MS = 10 * 60 * 1000;
/** The conversations an email lists; the rest are counted. */
export const UNREAD_DIGEST_MAX_THREADS = 10;

/** A conversation with customer messages the store has not read. */
export interface UnreadThread {
  orderId: string;
  orderNumber: string;
  customerName: string;
  unread: number;
  lastAt: Date;
}

/** What waits for the store: the most recent conversations, and how many there are in all. */
export interface UnreadOverview {
  threads: UnreadThread[];
  totalThreads: number;
  totalMessages: number;
}

/** The digest is due when none was ever sent, or the last one is at least the interval old. */
export function digestIsDue(lastSentAt: Date | null, now: Date): boolean {
  return lastSentAt === null || now.getTime() - lastSentAt.getTime() >= UNREAD_DIGEST_INTERVAL_MS;
}

export interface UnreadByOrder {
  orderId: string;
  count: number;
}

export abstract class OrderMessageRepository {
  public abstract create(message: NewOrderMessage): Promise<OrderMessage>;
  /** Oldest first; only the last `MAX_THREAD_MESSAGES` of a very long conversation. */
  public abstract listByOrder(orderId: string): Promise<OrderMessage[]>;
  public abstract findById(orderId: string, messageId: string): Promise<OrderMessage | null>;
  public abstract lastBySender(orderId: string, sender: MessageSender): Promise<OrderMessage | null>;
  /** Marks as read what the given senders wrote in that conversation; returns how many were still unread. */
  public abstract markRead(orderId: string, senders: MessageSender[]): Promise<number>;
  /** Replies from the store that a signed-in customer has not read yet, per order. */
  public abstract unreadForUser(userId: string): Promise<UnreadByOrder[]>;
  /** Customer messages the store has not read yet, per order, for the orders asked about; orders with none are left out. */
  public abstract unreadForOrders(orderIds: string[]): Promise<UnreadByOrder[]>;
  /** Conversations with at least one written message (not only system notes), most recently active first. */
  public abstract inbox(request: PageRequest): Promise<Page<InboxThread>>;
  /** The conversations with unread customer messages, newest first, up to `limit`, with the totals of all of them. */
  public abstract unreadOverview(limit: number): Promise<UnreadOverview>;
  /** How many conversations have messages from the customer that the store has not read. */
  public abstract unreadThreads(): Promise<number>;
}
