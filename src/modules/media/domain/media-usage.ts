export abstract class MediaUsage {
  /** Whether any record (category, product, variant, order item snapshot) still points at the stored image. */
  public abstract isReferenced(key: string): Promise<boolean>;
}
