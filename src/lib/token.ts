import jwt from 'jsonwebtoken';

import { Env } from '#src/common/constants/env.constants.ts';

const TWELVE_HOURS = 60 * 60 * 12;

function secret(): string {
  if (!Env.JWT_SECRET) throw new Error('JWT_SECRET missing');
  return Env.JWT_SECRET;
}

export function signAdminToken(): string {
  return jwt.sign({ role: 'admin' }, secret(), { expiresIn: TWELVE_HOURS });
}

export function callerRoleCodes(header: string | undefined): string[] {
  return readAdminToken(header) ? ['admin'] : ['guest'];
}

export function readAdminToken(header: string | undefined): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  try {
    const payload = jwt.verify(header.slice('Bearer '.length), secret());
    if (typeof payload !== 'object' || payload === null) return false;
    return (payload as { role?: string }).role === 'admin';
  } catch {
    return false;
  }
}
