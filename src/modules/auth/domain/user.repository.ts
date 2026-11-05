import { NewUser, User } from './user.js';

export abstract class UserRepository {
  public abstract findById(id: string): Promise<User | null>;
  /** Matches the username or the email, case-insensitively. */
  public abstract findByLogin(login: string): Promise<User | null>;
  public abstract existsByUsername(username: string): Promise<boolean>;
  public abstract existsByEmail(email: string): Promise<boolean>;
  public abstract create(user: NewUser): Promise<User>;
}
