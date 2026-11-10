/**
 * Port over the place where uploaded files live. The only adapter today is the server's own disk.
 * Keys are relative, forward-slash paths such as `images/2026/11/<uuid>.webp` or `invoices/2026/11/BD-1001.pdf`.
 */
export interface StoredFile {
  key: string;
  bytes: number;
  modifiedAt: Date;
}

export abstract class FileStorage {
  public abstract write(key: string, data: Buffer): Promise<void>;
  /** The file's bytes, or `null` when it does not exist. */
  public abstract read(key: string): Promise<Buffer | null>;
  /** Removes the file; removing a file that is already gone is not an error. */
  public abstract remove(key: string): Promise<void>;
  /** Every file under the prefix (`images`, `invoices`…), in no particular order. A prefix with no files is an empty list. */
  public abstract list(prefix: string): Promise<StoredFile[]>;
}
