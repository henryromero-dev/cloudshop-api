/**
 * Framework-agnostic errors raised by the domain and application layers.
 * `DomainErrorFilter` maps each one to an HTTP status at the edge.
 */
export abstract class DomainError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class EntityNotFoundError extends DomainError {
  constructor(entity: string, id?: string) {
    super(id ? `${entity} ${id} was not found` : `${entity} was not found`, 'not_found');
  }
}

export class ConflictError extends DomainError {
  constructor(message: string, code = 'conflict') {
    super(message, code);
  }
}

export class BusinessRuleError extends DomainError {
  constructor(message: string, code = 'business_rule_violation') {
    super(message, code);
  }
}

export class InvalidCredentialsError extends DomainError {
  constructor() {
    super('Invalid username or password', 'invalid_credentials');
  }
}

export class InsufficientStockError extends DomainError {
  constructor(public readonly variantId: string) {
    super(`Not enough stock for variant ${variantId}`, 'insufficient_stock');
  }
}

export class UnsupportedFileError extends DomainError {
  constructor(message = 'The file is not a supported image') {
    super(message, 'invalid_image');
  }
}

export class PaymentGatewayError extends DomainError {
  constructor(message: string) {
    super(message, 'payment_gateway_error');
  }
}

export class PaymentNotConfiguredError extends DomainError {
  constructor() {
    super('The payment provider is not configured', 'payment_not_configured');
  }
}

export class CaptchaUnavailableError extends DomainError {
  constructor() {
    super('The bot check could not be completed. Please try again.', 'captcha_unavailable');
  }
}

export class MailDeliveryError extends DomainError {
  constructor(message: string) {
    super(message, 'mail_delivery_failed');
  }
}

/** The store is "under construction": no new purchase can be started (payments already underway still finish). */
export class StoreClosedError extends DomainError {
  constructor() {
    super('The store is under construction and is not taking orders right now', 'store_closed');
  }
}
