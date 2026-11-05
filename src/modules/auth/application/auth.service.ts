import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { UserRole } from '../../../common/auth/roles.js';
import {
  ConflictError,
  EntityNotFoundError,
  InvalidCredentialsError,
} from '../../../common/errors/domain.errors.js';
import { PasswordHasher } from '../domain/password-hasher.js';
import { TokenService } from '../domain/token-service.js';
import { Session, User, UserView, toUserView } from '../domain/user.js';
import { UserRepository } from '../domain/user.repository.js';

export interface RegisterCommand {
  username: string;
  password: string;
  email?: string;
  displayName?: string;
}

@Injectable()
export class AuthService {
  /**
   * Real hash verified when the login does not exist, so response time does not reveal which usernames are registered.
   */
  private readonly decoyHash: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {
    this.decoyHash = this.hasher.hash(randomUUID());
  }

  public async register(command: RegisterCommand): Promise<Session> {
    const username = command.username.trim();
    const email = command.email?.trim() || null;

    if (await this.users.existsByUsername(username)) {
      throw new ConflictError('That username is already taken', 'username_taken');
    }
    if (email && (await this.users.existsByEmail(email))) {
      throw new ConflictError('That email is already registered', 'email_taken');
    }

    const user = await this.users.create({
      username,
      email,
      displayName: command.displayName?.trim() || username,
      passwordHash: await this.hasher.hash(command.password),
      role: UserRole.Customer,
    });
    return this.openSession(user);
  }

  public async login(login: string, password: string): Promise<Session> {
    const user = await this.users.findByLogin(login.trim());
    const valid = await this.hasher.verify(password, user?.passwordHash ?? (await this.decoyHash));
    if (!user || !valid) {
      throw new InvalidCredentialsError();
    }
    return this.openSession(user);
  }

  public async getProfile(userId: string): Promise<UserView> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new EntityNotFoundError('User', userId);
    }
    return toUserView(user);
  }

  private async openSession(user: User): Promise<Session> {
    const accessToken = await this.tokens.sign({
      id: user.id,
      username: user.username,
      role: user.role,
    });
    return { accessToken, user: toUserView(user) };
  }
}
