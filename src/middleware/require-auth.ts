import type { NextFunction, Request, Response } from 'express';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { resolveCaller } from '#src/lib/access.ts';

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { user } = await resolveCaller(req.header('authorization'));
    if (!user) {
      next(new RouteError(HttpStatusCodes.UNAUTHORIZED, '请先登录'));
      return;
    }
    resLocalsUser(_res, user);
    next();
  } catch (err) {
    next(err);
  }
}

function resLocalsUser(
  res: Response,
  user: { id: string; username: string; displayName: string; email: string; roleCode: string },
) {
  res.locals.user = user;
}
