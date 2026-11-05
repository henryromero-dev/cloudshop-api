export const UserRole = {
  Admin: 'admin',
  Customer: 'customer',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

/**
 * Claims carried by the access token and exposed to handlers through `@CurrentUser()`.
 */
export interface AuthenticatedUser {
  id: string;
  username: string;
  role: UserRole;
}
