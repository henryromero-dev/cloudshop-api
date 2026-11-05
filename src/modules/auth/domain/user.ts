import { UserRole } from '../../../common/auth/roles.js';

export interface User {
  id: string;
  username: string;
  email: string | null;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
}

export type NewUser = Omit<User, 'id' | 'createdAt'>;

/**
 * What the API exposes about a user. Never includes the password hash.
 */
export interface UserView {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
}

export interface Session {
  accessToken: string;
  user: UserView;
}

export const toUserView = (user: User): UserView => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  email: user.email ?? '',
  role: user.role,
});
