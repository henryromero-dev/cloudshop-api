import { Audit } from '../../../common/domain/audit.js';
import { Page, PageRequest } from '../../../common/domain/page.js';

export interface Customer extends Audit {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  documentId: string;
  address: string;
  loyaltyPoints: number;
}

export type CustomerInput = Pick<Customer, 'firstName' | 'lastName' | 'email' | 'phone' | 'documentId' | 'address'>;

export abstract class CustomerRepository {
  public abstract list(request: PageRequest): Promise<Page<Customer>>;
  public abstract listAll(): Promise<Customer[]>;
  public abstract findById(id: string): Promise<Customer | null>;
  public abstract findByEmail(email: string): Promise<Customer | null>;
  public abstract create(input: CustomerInput, actor: string): Promise<Customer>;
  /** Creates the customer, or returns the one that already has that email (safe against simultaneous requests). */
  public abstract createIfAbsent(input: CustomerInput, actor: string): Promise<Customer>;
  public abstract update(id: string, input: CustomerInput, actor: string): Promise<Customer | null>;
  public abstract delete(id: string, actor: string): Promise<boolean>;
}
