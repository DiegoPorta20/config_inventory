import { timingSafeEqual } from 'node:crypto';

/**
 * Compares two secrets without leaking, through timing, how many leading characters match.
 * `timingSafeEqual` throws on buffers of different sizes, so the length is checked first; the
 * length of a key is not a secret.
 */
export function secureCompare(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
