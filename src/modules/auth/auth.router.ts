import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import { Env } from '#src/common/constants/env.constants.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { sessionOf, sessionOfRoles } from '#src/lib/access.ts';
import { readBody } from '#src/lib/http.ts';
import { keysMatch } from '#src/lib/key.ts';
import { signAdminToken } from '#src/lib/token.ts';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 8;

const attempts = new Map<string, { count: number; reset: number }>();

const loginSchema = z.object({
  key: z.string().min(1, { error: '请输入管理密钥' }).max(200),
});

function limited(ip: string): boolean {
  const now = Date.now();
  const slot = attempts.get(ip);
  if (!slot || slot.reset < now) {
    attempts.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  slot.count += 1;
  return slot.count > MAX_TRIES;
}

const router = Router();

router.post('/login', async (req, res) => {
  const ip = req.ip ?? 'local';
  if (limited(ip)) {
    throw new RouteError(
      HttpStatusCodes.TOO_MANY_REQUESTS,
      '试得太多了，等一会儿再来',
    );
  }
  const { key } = readBody(loginSchema, req.body);
  if (!keysMatch(key, Env.ADMIN_KEY ?? '')) {
    throw new RouteError(HttpStatusCodes.UNAUTHORIZED, '密钥不正确');
  }
  attempts.delete(ip);
  const token = signAdminToken();
  res.status(HttpStatusCodes.OK).json({ token, ...(await sessionOfRoles(['admin'])) });
});

router.get('/me', async (req, res) => {
  res.status(HttpStatusCodes.OK).json(await sessionOf(req.header('authorization')));
});

export default router;
