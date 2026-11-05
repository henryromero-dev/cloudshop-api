import { AuthenticatedUser } from '../../../common/auth/roles.js';

export abstract class TokenService {
  public abstract sign(claims: AuthenticatedUser): Promise<string>;
  /** Returns the claims of a valid token, or `null` when it is malformed, tampered with or expired. */
  public abstract verify(token: string): Promise<AuthenticatedUser | null>;
}
