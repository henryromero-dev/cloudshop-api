import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthenticatedUser, UserRole } from '../../../common/auth/roles.js';
import { TokenService } from '../domain/token-service.js';

interface TokenPayload {
  sub: string;
  username: string;
  role: UserRole;
}

const ROLES = Object.values(UserRole) as string[];

@Injectable()
export class JwtTokenService extends TokenService {
  constructor(private readonly jwt: JwtService) {
    super();
  }

  public sign(claims: AuthenticatedUser): Promise<string> {
    const payload: TokenPayload = { sub: claims.id, username: claims.username, role: claims.role };
    return this.jwt.signAsync(payload);
  }

  public async verify(token: string): Promise<AuthenticatedUser | null> {
    try {
      const payload = await this.jwt.verifyAsync<TokenPayload>(token);
      if (!payload.sub || !ROLES.includes(payload.role)) {
        return null;
      }
      return { id: payload.sub, username: payload.username, role: payload.role };
    } catch {
      return null;
    }
  }
}
