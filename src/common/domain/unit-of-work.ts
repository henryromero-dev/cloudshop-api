/**
 * Port that groups several repository calls into one atomic transaction without leaking the persistence client.
 */
export abstract class UnitOfWork {
  public abstract run<T>(work: () => Promise<T>): Promise<T>;
}
