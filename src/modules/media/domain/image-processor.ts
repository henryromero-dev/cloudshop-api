export abstract class ImageProcessor {
  /**
   * Validates that the bytes are a real raster image (JPEG, PNG, WebP or GIF) and returns a normalized WebP:
   * bounded size, EXIF orientation applied, all metadata stripped. Throws `UnsupportedFileError` otherwise.
   */
  public abstract normalize(input: Buffer, maxSide?: number): Promise<Buffer>;
}
