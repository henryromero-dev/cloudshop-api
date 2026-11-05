/**
 * Contact and shipping data of a person. Shared by profiles, checkout and order snapshots.
 */
export interface CustomerDetails {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  city: string;
  zip: string;
  country: string;
}
