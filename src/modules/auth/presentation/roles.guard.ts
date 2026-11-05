import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, RequestWithUser } from '../../../common/auth/decorators.js';
import type { UserRole } from '../../../common/auth/roles.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) {
      return true;
    }
    const user = context.switchToHttp().getRequest<RequestWithUser>().user;
    if (user && required.includes(user.role)) {
      return true;
    }
    throw new ForbiddenException('You do not have access to this resource');
  }
}
