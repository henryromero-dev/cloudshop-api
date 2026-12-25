import { Injectable } from '@nestjs/common';
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { Database } from '../../../database/database.service.js';
import { customers } from '../../../database/schema.js';
import { Customer, CustomerInput, CustomerRepository } from '../domain/customer.js';

type CustomerRow = typeof customers.$inferSelect;

const alive = isNull(customers.deletedAt);

const toDomain = (row: CustomerRow): Customer => ({
  id: row.id,
  firstName: row.firstName,
  lastName: row.lastName,
  email: row.email,
  phone: row.phone,
  documentId: row.documentId,
  address: row.address,
  loyaltyPoints: row.loyaltyPoints,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
});

@Injectable()
export class DrizzleCustomerRepository extends CustomerRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(request: PageRequest): Promise<Page<Customer>> {
    const db = this.database.client;
    const rows = await db
      .select()
      .from(customers)
      .where(alive)
      .orderBy(asc(customers.lastName), asc(customers.firstName))
      .limit(request.pageSize)
      .offset(offsetOf(request));
    const [{ total }] = await db.select({ total: count() }).from(customers).where(alive);
    return { items: rows.map(toDomain), total, page: request.page, pageSize: request.pageSize };
  }

  public async listAll(): Promise<Customer[]> {
    const rows = await this.database.client
      .select()
      .from(customers)
      .where(alive)
      .orderBy(asc(customers.lastName), asc(customers.firstName));
    return rows.map(toDomain);
  }

  public async findById(id: string): Promise<Customer | null> {
    const [row] = await this.database.client.select().from(customers).where(and(alive, eq(customers.id, id))).limit(1);
    return row ? toDomain(row) : null;
  }

  public async findByEmail(email: string): Promise<Customer | null> {
    const [row] = await this.database.client
      .select()
      .from(customers)
      .where(and(alive, sql`lower(${customers.email}) = lower(${email})`))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  public async create(input: CustomerInput, actor: string): Promise<Customer> {
    const [row] = await this.database.client
      .insert(customers)
      .values({ ...input, createdBy: actor, updatedBy: actor })
      .returning();
    return toDomain(row);
  }

  public async createIfAbsent(input: CustomerInput, actor: string): Promise<Customer> {
    const [row] = await this.database.client
      .insert(customers)
      .values({ ...input, createdBy: actor, updatedBy: actor })
      .onConflictDoNothing()
      .returning();
    return row ? toDomain(row) : ((await this.findByEmail(input.email)) as Customer);
  }

  public async update(id: string, input: CustomerInput, actor: string): Promise<Customer | null> {
    const [row] = await this.database.client
      .update(customers)
      .set({ ...input, updatedBy: actor, updatedAt: new Date() })
      .where(and(alive, eq(customers.id, id)))
      .returning();
    return row ? toDomain(row) : null;
  }

  /** Soft delete: past orders keep pointing at the customer. */
  public async delete(id: string, actor: string): Promise<boolean> {
    const rows = await this.database.client
      .update(customers)
      .set({ deletedAt: new Date(), updatedBy: actor, updatedAt: new Date() })
      .where(and(alive, eq(customers.id, id)))
      .returning({ id: customers.id });
    return rows.length > 0;
  }
}
