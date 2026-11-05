import { Injectable } from '@nestjs/common';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { ConflictError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { Customer, CustomerInput, CustomerRepository } from '../domain/customer.js';

@Injectable()
export class CustomersService {
  constructor(private readonly customers: CustomerRepository) {}

  public listPage(request: PageRequest): Promise<Page<Customer>> {
    return this.customers.list(request);
  }

  public listAll(): Promise<Customer[]> {
    return this.customers.listAll();
  }

  public async get(id: string): Promise<Customer> {
    const customer = await this.customers.findById(id);
    if (!customer) {
      throw new EntityNotFoundError('Customer', id);
    }
    return customer;
  }

  public async create(input: CustomerInput, actor: string): Promise<Customer> {
    await this.assertEmailAvailable(input.email);
    return this.customers.create(input, actor);
  }

  public async update(id: string, input: CustomerInput, actor: string): Promise<Customer> {
    await this.assertEmailAvailable(input.email, id);
    const updated = await this.customers.update(id, input, actor);
    if (!updated) {
      throw new EntityNotFoundError('Customer', id);
    }
    return updated;
  }

  /** Soft delete: past orders keep their customer. */
  public async remove(id: string, actor: string): Promise<void> {
    if (!(await this.customers.delete(id, actor))) {
      throw new EntityNotFoundError('Customer', id);
    }
  }

  private async assertEmailAvailable(email: string, ownId?: string): Promise<void> {
    const existing = await this.customers.findByEmail(email);
    if (existing && existing.id !== ownId) {
      throw new ConflictError('A customer with that email already exists', 'email_taken');
    }
  }
}
