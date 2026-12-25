import { Injectable } from '@nestjs/common';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { UserRepository } from '../../auth/domain/user.repository.js';
import { DEFAULT_COUNTRY, Profile, ProfileRepository } from '../domain/profile.js';

@Injectable()
export class ProfileService {
  constructor(
    private readonly profiles: ProfileRepository,
    private readonly users: UserRepository,
  ) {}

  /**
   * Returns the saved profile, or an empty one prefilled with the account email.
   */
  public async get(userId: string): Promise<Profile> {
    const saved = await this.profiles.findByUserId(userId);
    if (saved) {
      return saved;
    }
    const user = await this.users.findById(userId);
    if (!user) {
      throw new EntityNotFoundError('User', userId);
    }
    return {
      email: user.email ?? '',
      firstName: '',
      lastName: '',
      phone: '',
      documentId: '',
      address: '',
      city: '',
      state: '',
      zip: '',
      country: DEFAULT_COUNTRY,
    };
  }

  public async save(userId: string, profile: Profile): Promise<Profile> {
    if (!(await this.users.findById(userId))) {
      throw new EntityNotFoundError('User', userId);
    }
    return this.profiles.save(userId, profile);
  }
}
