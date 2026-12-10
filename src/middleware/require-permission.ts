import type { NextFunction, Request, Response } from 'express';

import { assertPermission } from '#src/lib/access.ts';

export function requirePermission(...codes: string[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      await assertPermission(req.header('authorization'), ...codes);
      next();
    } catch (error) {
      next(error);
    }
  };
}
