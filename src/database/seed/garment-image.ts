const SHIRT_PATH =
  'M70 20 L30 40 L10 85 L45 100 L45 190 L155 190 L155 100 L190 85 L170 40 L130 20 Q100 45 70 20 Z';

/**
 * SVG of a t-shirt used to produce the demo product pictures (rasterized to WebP and written to disk by the seed).
 */
export function buildGarmentSvg(hex: string, label: string): string {
  const safeLabel = label.replace(/[<>&"']/g, '');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240" width="400" height="480">' +
    '<rect width="200" height="240" fill="#f3f3f3"/>' +
    `<path d="${SHIRT_PATH}" fill="${hex}" stroke="#00000033" stroke-width="2"/>` +
    `<text x="100" y="225" font-family="Arial" font-size="11" fill="#555" text-anchor="middle">${safeLabel}</text>` +
    '</svg>'
  );
}
