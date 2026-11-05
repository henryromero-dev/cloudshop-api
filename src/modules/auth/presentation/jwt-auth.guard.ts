import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, RequestWithUser } from '../../../common/auth/decorators.js';
import { TokenService } from '../domain/token-service.js';

/**
 * Global guard. Every route requires a valid bearer token unless it is marked `@Public()`;
 * public routes still receive `request.user` when a valid token is sent.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractToken(request);
    const claims = token ? await this.tokens.verify(token) : null;

    if (claims) {
      request.user = claims;
      return true;
    }
    if (isPublic) {
      return true;
    }
    throw new UnauthorizedException('A valid access token is required');
  }

  private extractToken(request: RequestWithUser): string | null {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' && token ? token : null;
  }
}
