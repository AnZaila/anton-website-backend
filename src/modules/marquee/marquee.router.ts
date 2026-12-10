import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { httpUrl, mediaUrl, sortOrder } from '#src/lib/schemas.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

const marqueeSchema = z.object({
  name: z.string().trim().min(1, { error: '写一个名称' }).max(80),
  imageUrl: mediaUrl,
  url: httpUrl,
  sortOrder,
});

const order = [{ sortOrder: 'asc' as const }, { id: 'asc' as const }];

const router = Router();

router.get('/', requirePermission('marquee:view', 'marquee:write'), async (_req, res) => {
  const items = await prisma.marquee.findMany({ orderBy: order });
  res.status(HttpStatusCodes.OK).json({ items });
});

router.post('/', requireAuth, requirePermission('marquee:write'), async (req, res) => {
  const input = readBody(marqueeSchema, req.body);
  const item = await prisma.marquee.create({ data: input });
  res.status(HttpStatusCodes.CREATED).json(item);
});

router.put('/:id', requireAuth, requirePermission('marquee:write'), async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(marqueeSchema, req.body);
  const existing = await prisma.marquee.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这条跑马灯');
  if (existing.imageUrl !== input.imageUrl) await removeStored(existing.imageUrl);
  const item = await prisma.marquee.update({ where: { id }, data: input });
  res.status(HttpStatusCodes.OK).json(item);
});

router.delete('/:id', requireAuth, requirePermission('marquee:write'), async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.marquee.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这条跑马灯');
  await removeStored(existing.imageUrl);
  await prisma.marquee.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
