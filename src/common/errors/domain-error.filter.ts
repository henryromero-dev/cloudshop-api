import { ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';
import {
  BusinessRuleError,
  CaptchaUnavailableError,
  ConflictError,
  DomainError,
  EntityNotFoundError,
  InsufficientStockError,
  InvalidCredentialsError,
  PaymentGatewayError,
  PaymentNotConfiguredError,
  StoreClosedError,
  UnsupportedFileError,
} from './domain.errors.js';

const POSTGRES_UNIQUE_VIOLATION = '23505';
const POSTGRES_FOREIGN_KEY_VIOLATION = '23503';
const POSTGRES_CHECK_VIOLATION = '23514';
const POSTGRES_NUMERIC_OUT_OF_RANGE = '22003';
const POSTGRES_INVALID_TEXT = '22P02';

interface PostgresError {
  code?: string;
  detail?: string;
}

function statusOf(error: DomainError): number {
  if (error instanceof EntityNotFoundError) return HttpStatus.NOT_FOUND;
  if (error instanceof ConflictError || error instanceof InsufficientStockError) {
    return HttpStatus.CONFLICT;
  }
  if (error instanceof InvalidCredentialsError) return HttpStatus.UNAUTHORIZED;
  if (error instanceof BusinessRuleError) return HttpStatus.UNPROCESSABLE_ENTITY;
  if (error instanceof UnsupportedFileError) return HttpStatus.UNSUPPORTED_MEDIA_TYPE;
  if (error instanceof CaptchaUnavailableError || error instanceof StoreClosedError) {
    return HttpStatus.SERVICE_UNAVAILABLE;
  }
  if (error instanceof PaymentNotConfiguredError) return HttpStatus.SERVICE_UNAVAILABLE;
  if (error instanceof PaymentGatewayError) return HttpStatus.BAD_GATEWAY;
  return HttpStatus.INTERNAL_SERVER_ERROR;
}

/**
 * Translates domain errors and the few Postgres integrity errors worth surfacing into consistent JSON problems.
 * Everything else (HTTP exceptions, validation errors, unexpected failures) is delegated to Nest's default handler.
 */
@Catch()
export class DomainErrorFilter extends BaseExceptionFilter {
  public override catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof DomainError) {
      response.status(statusOf(exception)).json({
        statusCode: statusOf(exception),
        code: exception.code,
        message: exception.message,
      });
      return;
    }

    const database = this.asPostgresError(exception);
    if (database?.code === POSTGRES_UNIQUE_VIOLATION) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        code: 'duplicate_value',
        message: 'A record with the same unique value already exists',
      });
      return;
    }
    if (database?.code === POSTGRES_FOREIGN_KEY_VIOLATION) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        code: 'referenced_value',
        message: 'The record is referenced by, or references, another record',
      });
      return;
    }
    if (database?.code === POSTGRES_CHECK_VIOLATION) {
      response.status(HttpStatus.UNPROCESSABLE_ENTITY).json({
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'invalid_value',
        message: 'A value is outside the allowed range',
      });
      return;
    }
    if (database?.code === POSTGRES_NUMERIC_OUT_OF_RANGE || database?.code === POSTGRES_INVALID_TEXT) {
      response.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'invalid_value',
        message: 'A value is not valid',
      });
      return;
    }

    super.catch(exception, host);
  }

  private asPostgresError(exception: unknown): PostgresError | null {
    const candidate = (exception as { cause?: unknown })?.cause ?? exception;
    if (typeof candidate === 'object' && candidate !== null && 'code' in candidate) {
      return candidate as PostgresError;
    }
    return null;
  }
}
