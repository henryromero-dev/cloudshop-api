export abstract class PasswordHasher {
  public abstract hash(plain: string): Promise<string>;
  public abstract verify(plain: string, hash: string): Promise<boolean>;
}
