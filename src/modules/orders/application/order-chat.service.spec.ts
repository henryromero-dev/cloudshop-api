import { beforeEach, describe, expect, it } from 'vitest';
import { AuthenticatedUser, UserRole } from '../../../common/auth/roles.js';
import { Page } from '../../../common/domain/page.js';
import { BusinessRuleError, EntityNotFoundError, UnsupportedFileError } from '../../../common/errors/domain.errors.js';
import { FileStorage, StoredFile } from '../../media/domain/file-storage.js';
import { ImageProcessor } from '../../media/domain/image-processor.js';
import { Order, OrderRepository, OrderStatus } from '../domain/order.js';
import {
  InboxThread,
  MessageSender,
  NewOrderMessage,
  OrderMessage,
  OrderMessageRepository,
  UnreadByOrder,
} from '../domain/order-message.js';
import { OrderChatNotificationsService } from './order-chat-notifications.service.js';
import { OrderChatService } from './order-chat.service.js';

class InMemoryMessages extends OrderMessageRepository {
  public rows: OrderMessage[] = [];
  public failure: Error | null = null;

  public async create(message: NewOrderMessage) {
    if (this.failure) throw this.failure;
    const row: OrderMessage = {
      ...message,
      id: `m-${this.rows.length + 1}`,
      createdAt: new Date(Date.UTC(2026, 10, 15, 12, this.rows.length)),
      readAt: null,
    };
    this.rows.push(row);
    return row;
  }
  public async listByOrder(orderId: string) {
    return this.rows.filter((row) => row.orderId === orderId);
  }
  public async findById(orderId: string, messageId: string) {
    return this.rows.find((row) => row.orderId === orderId && row.id === messageId) ?? null;
  }
  public async lastBySender(orderId: string, sender: MessageSender) {
    return this.rows.findLast((row) => row.orderId === orderId && row.sender === sender) ?? null;
  }
  public async markRead(orderId: string, senders: MessageSender[]) {
    const unread = this.rows.filter((row) => row.orderId === orderId && senders.includes(row.sender) && !row.readAt);
    unread.forEach((row) => (row.readAt = new Date()));
    return unread.length;
  }
  public async unreadForUser(): Promise<UnreadByOrder[]> {
    return [{ orderId: 'o-1', count: 2 }];
  }
  public async inbox(): Promise<Page<InboxThread>> {
    return { items: [], total: 0, page: 1, pageSize: 10 };
  }
  public async unreadForOrders(orderIds: string[]): Promise<UnreadByOrder[]> {
    return orderIds.includes('o-1') ? [{ orderId: 'o-1', count: 4 }] : [];
  }
  public async unreadThreads() {
    return 3;
  }
  public async unreadOverview() {
    return { threads: [], totalThreads: 0, totalMessages: 0 };
  }
}

class InMemoryStorage extends FileStorage {
  public files = new Map<string, Buffer>();
  public async write(key: string, data: Buffer) {
    this.files.set(key, data);
  }
  public async read(key: string) {
    return this.files.get(key) ?? null;
  }
  public async remove(key: string) {
    this.files.delete(key);
  }
  public async list(): Promise<StoredFile[]> {
    return [];
  }
}

class FakeImages extends ImageProcessor {
  public async normalize(input: Buffer) {
    if (input.toString() === 'not an image') throw new UnsupportedFileError();
    return Buffer.from(`webp:${input.toString()}`);
  }
}

const owner: AuthenticatedUser = { id: 'u-1', username: 'bea', role: UserRole.Customer };
const stranger: AuthenticatedUser = { id: 'u-2', username: 'eve', role: UserRole.Customer };

const orderOf = (id: string, overrides: Partial<Order> = {}) =>
  ({ id, number: `BD-${id}`, userId: 'u-1', status: OrderStatus.Pending, ...overrides }) as unknown as Order;

describe('OrderChatService', () => {
  let messages: InMemoryMessages;
  let storage: InMemoryStorage;
  let notified: { order: Order; message: OrderMessage; previousAt: Date | null }[];
  let orders: Map<string, Order>;
  let chat: OrderChatService;

  beforeEach(() => {
    messages = new InMemoryMessages();
    storage = new InMemoryStorage();
    notified = [];
    orders = new Map([
      ['o-1', orderOf('o-1')],
      ['o-delivered', orderOf('o-delivered', { status: OrderStatus.Delivered })],
      ['o-cancelled', orderOf('o-cancelled', { status: OrderStatus.Cancelled })],
      ['o-guest', orderOf('o-guest', { userId: null })],
    ]);
    chat = new OrderChatService(
      { findById: async (id: string) => orders.get(id) ?? null } as unknown as OrderRepository,
      messages,
      storage,
      new FakeImages(),
      {
        tryNotify: async (order: Order, message: OrderMessage, previousAt: Date | null) => {
          notified.push({ order, message, previousAt });
        },
      } as unknown as OrderChatNotificationsService,
    );
  });

  describe('reading', () => {
    it('shows the owner their conversation, open while the order is', async () => {
      await chat.sendAsCustomer('o-1', owner, { body: 'hola' });

      const conversation = await chat.conversationForCustomer('o-1', owner);

      expect(conversation.open).toBe(true);
      expect(conversation.messages).toEqual([
        expect.objectContaining({ sender: 'customer', body: 'hola', hasAttachment: false, readAt: null }),
      ]);
      expect(conversation.messages[0]).not.toHaveProperty('attachmentKey');
    });

    it('reports someone else’s order, and one that does not exist, the same way', async () => {
      await expect(chat.conversationForCustomer('o-1', stranger)).rejects.toBeInstanceOf(EntityNotFoundError);
      await expect(chat.conversationForCustomer('nope', owner)).rejects.toBeInstanceOf(EntityNotFoundError);
      await expect(chat.conversationForCustomer('o-guest', owner)).rejects.toBeInstanceOf(EntityNotFoundError);
    });

    it('is closed, but still readable, once the order is delivered or cancelled', async () => {
      expect((await chat.conversationForCustomer('o-delivered', owner)).open).toBe(false);
      expect((await chat.conversationForAdmin('o-cancelled')).open).toBe(false);
    });

    it('is not open for a guest order, which the store can still look up', async () => {
      expect(await chat.conversationForAdmin('o-guest')).toEqual({ open: false, messages: [] });
    });
  });

  describe('writing', () => {
    it('trims the text and keeps who wrote it', async () => {
      const sent = await chat.sendAsCustomer('o-1', owner, { body: '  hola  ' });
      const reply = await chat.sendAsAdmin('o-1', { body: 'buenas' });

      expect(sent).toMatchObject({ sender: 'customer', body: 'hola' });
      expect(reply).toMatchObject({ sender: 'admin', body: 'buenas' });
    });

    it('needs some text or a picture', async () => {
      const empty = chat.sendAsCustomer('o-1', owner, { body: '   ' });
      await expect(empty).rejects.toMatchObject({ code: 'message_empty' });
      await expect(chat.sendAsAdmin('o-1', {})).rejects.toBeInstanceOf(BusinessRuleError);
      expect(messages.rows).toHaveLength(0);
    });

    it.each(['o-delivered', 'o-cancelled'])('is refused once the order is closed (%s)', async (id) => {
      await expect(chat.sendAsCustomer(id, owner, { body: 'hola' })).rejects.toMatchObject({ code: 'chat_closed' });
      await expect(chat.sendAsAdmin(id, { body: 'hola' })).rejects.toMatchObject({ code: 'chat_closed' });
    });

    it('is refused for a guest order, even to the store', async () => {
      await expect(chat.sendAsAdmin('o-guest', { body: 'hola' })).rejects.toMatchObject({ code: 'chat_unavailable' });
    });

    it('is refused to someone who does not own the order', async () => {
      await expect(chat.sendAsCustomer('o-1', stranger, { body: 'hola' })).rejects.toBeInstanceOf(EntityNotFoundError);
    });
  });

  describe('pictures', () => {
    it('are normalized and stored under the order, and only their presence is shown', async () => {
      const sent = await chat.sendAsCustomer('o-1', owner, { body: 'comprobante', image: Buffer.from('png') });

      expect(sent.hasAttachment).toBe(true);
      const [key] = [...storage.files.keys()];
      expect(key).toMatch(/^chat\/o-1\/[0-9a-f-]{36}\.webp$/);
      expect(storage.files.get(key)?.toString()).toBe('webp:png');
      expect(messages.rows[0].attachmentKey).toBe(key);
      expect(sent).not.toHaveProperty('attachmentKey');
    });

    it('can be the whole message', async () => {
      const sent = await chat.sendAsAdmin('o-1', { image: Buffer.from('png') });
      expect(sent).toMatchObject({ body: '', hasAttachment: true });
    });

    it('that are not pictures are refused, leaving nothing behind', async () => {
      await expect(chat.sendAsCustomer('o-1', owner, { image: Buffer.from('not an image') })).rejects.toBeInstanceOf(
        UnsupportedFileError,
      );
      expect(storage.files.size).toBe(0);
      expect(messages.rows).toHaveLength(0);
    });

    it('are removed again when the message could not be saved', async () => {
      messages.failure = new Error('database down');

      await expect(chat.sendAsCustomer('o-1', owner, { image: Buffer.from('png') })).rejects.toThrow('database down');

      expect(storage.files.size).toBe(0);
    });

    it('are given back to the owner and to the store, and to nobody else', async () => {
      const sent = await chat.sendAsCustomer('o-1', owner, { image: Buffer.from('png') });

      expect((await chat.attachmentForCustomer('o-1', sent.id, owner)).toString()).toBe('webp:png');
      expect((await chat.attachmentForAdmin('o-1', sent.id)).toString()).toBe('webp:png');
      await expect(chat.attachmentForCustomer('o-1', sent.id, stranger)).rejects.toBeInstanceOf(EntityNotFoundError);
    });

    it('are not found for a message without one, or one that belongs to another order', async () => {
      const plain = await chat.sendAsCustomer('o-1', owner, { body: 'solo texto' });
      orders.set('o-2', orderOf('o-2'));
      const elsewhere = await chat.sendAsCustomer('o-2', owner, { image: Buffer.from('png') });

      await expect(chat.attachmentForCustomer('o-1', plain.id, owner)).rejects.toBeInstanceOf(EntityNotFoundError);
      await expect(chat.attachmentForCustomer('o-1', elsewhere.id, owner)).rejects.toBeInstanceOf(EntityNotFoundError);
    });
  });

  describe('notifying the other side', () => {
    it('hands each message over with when the same side last wrote, so the quiet period can apply', async () => {
      await chat.sendAsCustomer('o-1', owner, { body: 'uno' });
      await chat.sendAsCustomer('o-1', owner, { body: 'dos' });
      await chat.sendAsAdmin('o-1', { body: 'respuesta' });

      expect(notified.map((call) => [call.message.sender, call.previousAt])).toEqual([
        ['customer', null],
        ['customer', messages.rows[0].createdAt],
        ['admin', null],
      ]);
    });

    it('does not tell anyone about a message that was refused', async () => {
      await chat.sendAsCustomer('o-delivered', owner, { body: 'hola' }).catch(() => undefined);
      expect(notified).toHaveLength(0);
    });
  });

  describe('reading receipts', () => {
    it('marks what the store wrote, and the notes of the system, when the customer reads', async () => {
      await chat.sendAsAdmin('o-1', { body: 'hola' });
      await chat.tryPostStatusChange(orderOf('o-1', { status: OrderStatus.Paid }));
      await chat.sendAsCustomer('o-1', owner, { body: 'gracias' });

      expect(await chat.markReadAsCustomer('o-1', owner)).toEqual({ read: 2 });
      expect(await chat.markReadAsCustomer('o-1', owner)).toEqual({ read: 0 });
      expect(messages.rows.find((row) => row.sender === 'customer')?.readAt).toBeNull();
    });

    it('marks what the customer wrote when the store reads', async () => {
      await chat.sendAsCustomer('o-1', owner, { body: 'hola' });
      await chat.sendAsAdmin('o-1', { body: 'buenas' });

      expect(await chat.markReadAsAdmin('o-1')).toEqual({ read: 1 });
      expect(messages.rows.find((row) => row.sender === 'admin')?.readAt).toBeNull();
    });

    it('does not let a customer mark someone else’s conversation', async () => {
      await expect(chat.markReadAsCustomer('o-1', stranger)).rejects.toBeInstanceOf(EntityNotFoundError);
    });
  });

  describe('status notes', () => {
    it('leaves the new status in the conversation, as a note from the system', async () => {
      await chat.tryPostStatusChange(orderOf('o-1', { status: OrderStatus.Shipped }));

      expect(messages.rows).toEqual([
        expect.objectContaining({ orderId: 'o-1', sender: 'system', body: 'shipped', attachmentKey: null }),
      ]);
    });

    it('also notes the closing status, which is what closes the conversation', async () => {
      await chat.tryPostStatusChange(orderOf('o-1', { status: OrderStatus.Cancelled }));
      expect(messages.rows[0].body).toBe('cancelled');
    });

    it('leaves nothing in a guest order, which has no conversation', async () => {
      await chat.tryPostStatusChange(orderOf('o-guest', { userId: null, status: OrderStatus.Paid }));
      expect(messages.rows).toHaveLength(0);
    });

    it('never fails the status change it is a side effect of', async () => {
      messages.failure = new Error('database down');
      await expect(chat.tryPostStatusChange(orderOf('o-1', { status: OrderStatus.Paid }))).resolves.toBeUndefined();
    });
  });

  it('passes on the counters the repository keeps', async () => {
    expect(await chat.unreadForCustomer(owner)).toEqual([{ orderId: 'o-1', count: 2 }]);
    expect(await chat.unreadThreads()).toEqual({ threads: 3 });
  });
});
