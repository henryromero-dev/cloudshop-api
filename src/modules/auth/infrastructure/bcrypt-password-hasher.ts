import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { PasswordHasher } from '../domain/password-hasher.js';

const COST = 12;

@Injectable()
export class BcryptPasswordHasher extends PasswordHasher {
  public hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, COST);
  }

  public verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
