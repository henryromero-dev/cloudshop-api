/**
 * Contact and shipping data of a person. Shared by profiles, checkout and order snapshots.
 */
export interface CustomerDetails {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  /** Cédula / RIF of the customer. Empty only on records from before the field existed. */
  documentId: string;
  address: string;
  city: string;
  /** State of the address. Empty only on records from before the field existed. */
  state: string;
  zip: string;
  country: string;
}
