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

const skillSchema = z.object({
  name: z.string().trim().min(1, { error: '写一个技能名' }).max(80),
  category: z.string().trim().min(1, { error: '写一个分类' }).max(40),
  level: z
    .number({ error: '熟练程度需要是数字' })
    .int()
    .min(1, { error: '熟练程度从 1 开始' })
    .max(5, { error: '熟练程度最高 5' }),
  iconUrl: mediaUrl,
  url: httpUrl,
  sortOrder,
});

const router = Router();

router.get('/', requirePermission('skills:view', 'skills:write'), async (_req, res) => {
  const items = await prisma.skill.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  res.status(HttpStatusCodes.OK).json({ items });
});

router.post('/', requireAuth, requirePermission('skills:write'), async (req, res) => {
  const input = readBody(skillSchema, req.body);
  const skill = await prisma.skill.create({ data: input });
  res.status(HttpStatusCodes.CREATED).json(skill);
});

router.put('/:id', requireAuth, requirePermission('skills:write'), async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(skillSchema, req.body);
  const existing = await prisma.skill.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项技能');
  if (existing.iconUrl !== input.iconUrl) await removeStored(existing.iconUrl);
  const skill = await prisma.skill.update({ where: { id }, data: input });
  res.status(HttpStatusCodes.OK).json(skill);
});

router.delete('/:id', requireAuth, requirePermission('skills:write'), async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.skill.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项技能');
  await removeStored(existing.iconUrl);
  await prisma.skill.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
