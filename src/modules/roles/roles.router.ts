import { Router } from 'express';

import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { prisma } from '#src/lib/prisma.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const router = Router();

router.get('/', requireAuth, async (_req, res) => {
  const items = await prisma.role.findMany({ orderBy: { id: 'asc' } });
  res.status(HttpStatusCodes.OK).json({ items });
});

export default router;
