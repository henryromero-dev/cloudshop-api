import { Module } from '@nestjs/common';
import { CustomersService } from './application/customers.service.js';
import { CustomerRepository } from './domain/customer.js';
import { DrizzleCustomerRepository } from './infrastructure/drizzle-customer.repository.js';
import { AdminCustomersController } from './presentation/customers.controller.js';

@Module({
  controllers: [AdminCustomersController],
  providers: [CustomersService, { provide: CustomerRepository, useClass: DrizzleCustomerRepository }],
  exports: [CustomerRepository],
})
export class CustomersModule {}
