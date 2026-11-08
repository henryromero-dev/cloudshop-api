import { VENEZUELA } from '../../../common/domain/venezuela.js';
import { CustomerDetails } from '../../../common/domain/customer-details.js';

/**
 * The details a signed-in customer keeps on file. The storefront uses them to prefill the checkout.
 */
export type Profile = CustomerDetails;

export const DEFAULT_COUNTRY = VENEZUELA;

export abstract class ProfileRepository {
  public abstract findByUserId(userId: string): Promise<Profile | null>;
  public abstract save(userId: string, profile: Profile): Promise<Profile>;
}
