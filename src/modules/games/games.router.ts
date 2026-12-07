import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { httpUrl, mediaUrl, optionalScore, plainScore, sortOrder } from '#src/lib/schemas.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const statuses = ['playing', 'finished', 'shelved', 'wishlist'] as const;

const gameSchema = z.object({
  title: z.string().trim().min(1, { error: '写一个名字' }).max(160),
  coverUrl: mediaUrl,
  url: httpUrl,
  description: z.string().trim().max(5000),
  status: z.enum(statuses, { error: '状态不正确' }),
  platform: z.string().trim().max(80),
  rating: optionalScore,
  sortOrder,
});

const order = [{ sortOrder: 'asc' as const }, { id: 'desc' as const }];

const router = Router();

router.get('/', async (_req, res) => {
  const items = await prisma.game.findMany({ orderBy: order });
  res.status(HttpStatusCodes.OK).json({ items: items.map(withScore) });
});

router.get('/:id', async (req, res) => {
  const id = readId(req.params.id);
  const item = await prisma.game.findUnique({ where: { id } });
  if (!item) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个游戏');
  res.status(HttpStatusCodes.OK).json(withScore(item));
});

router.post('/', requireAuth, async (req, res) => {
  const input = readBody(gameSchema, req.body);
  const item = await prisma.game.create({ data: input });
  res.status(HttpStatusCodes.CREATED).json(withScore(item));
});

router.put('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(gameSchema, req.body);
  const existing = await prisma.game.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个游戏');
  if (existing.coverUrl !== input.coverUrl)
    await removeStored(existing.coverUrl);
  const item = await prisma.game.update({ where: { id }, data: input });
  res.status(HttpStatusCodes.OK).json(withScore(item));
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.game.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个游戏');
  await removeStored(existing.coverUrl);
  await prisma.game.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

function withScore<T extends { rating: { toString(): string } | null }>(item: T) {
  return { ...item, rating: plainScore(item.rating) };
}

export default router;
