import { ArgumentsHost, HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DomainErrorFilter } from './domain-error.filter.js';
import {
  BusinessRuleError,
  ConflictError,
  EntityNotFoundError,
  InsufficientStockError,
  InvalidCredentialsError,
  PaymentGatewayError,
  PaymentNotConfiguredError,
} from './domain.errors.js';

function run(error: unknown) {
  const json = vi.fn();
  const status = vi.fn((_code: number) => ({ json }));
  const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) } as unknown as ArgumentsHost;
  const filter = new DomainErrorFilter();
  const fallback = vi.spyOn(Object.getPrototypeOf(DomainErrorFilter.prototype), 'catch').mockImplementation(() => undefined);

  filter.catch(error, host);
  const result = { status: status.mock.calls[0]?.[0], body: json.mock.calls[0]?.[0], delegated: fallback.mock.calls.length > 0 };
  fallback.mockRestore();
  return result;
}

describe('DomainErrorFilter', () => {
  it.each([
    [new EntityNotFoundError('Order', '1'), 404, 'not_found'],
    [new ConflictError('taken', 'username_taken'), 409, 'username_taken'],
    [new InsufficientStockError('v-1'), 409, 'insufficient_stock'],
    [new InvalidCredentialsError(), 401, 'invalid_credentials'],
    [new BusinessRuleError('nope', 'empty_cart'), 422, 'empty_cart'],
    [new PaymentNotConfiguredError(), 503, 'payment_not_configured'],
    [new PaymentGatewayError('down'), 502, 'payment_gateway_error'],
  ])('maps %s to %i', (error, status, code) => {
    const result = run(error);
    expect(result.status).toBe(status);
    expect(result.body).toMatchObject({ statusCode: status, code });
    expect(result.delegated).toBe(false);
  });

  it('maps Postgres integrity errors, including ones wrapped as `cause` by the ORM', () => {
    expect(run({ code: '23505', constraint: 'users_username_lower_uq' })).toMatchObject({ status: 409, body: { code: 'duplicate_value' } });
    expect(run({ cause: { code: '23503' } })).toMatchObject({ status: 409, body: { code: 'referenced_value' } });
    expect(run({ cause: { code: '23514' } })).toMatchObject({ status: 422, body: { code: 'invalid_value' } });
  });

  it('leaves everything else to the default Nest handler', () => {
    expect(run(new HttpException('bad', 400)).delegated).toBe(true);
    expect(run(new Error('boom')).delegated).toBe(true);
  });
});
