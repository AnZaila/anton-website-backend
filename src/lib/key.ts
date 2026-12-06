import { createHash, timingSafeEqual } from 'node:crypto';

export function keysMatch(input: string, expected: string): boolean {
  const left = createHash('sha256').update(input).digest();
  const right = createHash('sha256').update(expected).digest();
  return timingSafeEqual(left, right);
}
