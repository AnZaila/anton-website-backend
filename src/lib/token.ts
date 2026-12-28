import jwt from 'jsonwebtoken';

import { Env } from '#src/common/constants/env.constants.ts';

const SEVEN_DAYS = 60 * 60 * 24 * 7;

export type AuthPayload = {
  userId: string;
  username: string;
  role: string;
};

function secret(): string {
  if (!Env.JWT_SECRET) throw new Error('JWT_SECRET missing');
  return Env.JWT_SECRET;
}

export function signUserToken(user: { id: string; username: string; roleCode: string }): string {
  return jwt.sign(
    { sub: user.id, username: user.username, role: user.roleCode },
    secret(),
    { expiresIn: SEVEN_DAYS },
  );
}

export function readAuthToken(header: string | undefined): AuthPayload | null {
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const raw = jwt.verify(header.slice('Bearer '.length), secret());
    if (typeof raw !== 'object' || raw === null) return null;
    const payload = raw as { sub?: unknown; username?: unknown; role?: unknown };
    if (typeof payload.role !== 'string' || !payload.role) return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    return {
      userId: payload.sub,
      username: typeof payload.username === 'string' ? payload.username : '',
      role: payload.role,
    };
  } catch {
    return null;
  }
}

export function callerRoleCodes(header: string | undefined): string[] {
  const auth = readAuthToken(header);
  if (!auth) return ['guest'];
  return [auth.role];
}

export function readAdminToken(header: string | undefined): boolean {
  const auth = readAuthToken(header);
  return auth?.role === 'admin';
}
