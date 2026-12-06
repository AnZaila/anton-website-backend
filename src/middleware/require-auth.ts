import type { NextFunction, Request, Response } from 'express';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { readAdminToken } from '#src/lib/token.ts';

export function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!readAdminToken(req.header('authorization'))) {
    next(new RouteError(HttpStatusCodes.UNAUTHORIZED, '请先输入管理密钥'));
    return;
  }
  next();
}
