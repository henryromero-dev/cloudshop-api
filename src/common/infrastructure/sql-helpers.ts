/**
 * Escapes the characters that have a special meaning inside a LIKE / ILIKE pattern.
 */
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export const contains = (value: string): string => `%${escapeLike(value.trim())}%`;
