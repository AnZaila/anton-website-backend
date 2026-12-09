import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId, readPage, readQueryText } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { httpUrl, mediaUrl, optionalScore, plainScore, sortOrder } from '#src/lib/schemas.ts';
import { joinTags, splitTags } from '#src/lib/tags.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const statuses = ['watching', 'finished', 'shelved', 'planned'] as const;
const dayPattern = /^(\d{4})-(\d{2})-(\d{2})$/;

const day = z.string().trim().regex(dayPattern, { error: '日期不正确' }).nullable();

const animeSchema = z.object({
  title: z.string().trim().min(1, { error: '写一个名字' }).max(160),
  coverUrl: mediaUrl,
  url: httpUrl,
  description: z.string().trim().max(5000),
  status: z.enum(statuses, { error: '状态不正确' }),
  episodes: z
    .number({ error: '集数需要是数字' })
    .int()
    .min(1, { error: '集数至少为 1' })
    .max(9999)
    .nullable(),
  rating: optionalScore,
  releasedAt: day,
  tags: z.array(z.string().trim().min(1).max(24)).max(12),
  sortOrder,
});

const order = [{ sortOrder: 'asc' as const }, { id: 'desc' as const }];

type AnimeRow = {
  rating: { toString(): string } | null;
  tags: string;
};

function readDay(value: string | null): Date | null {
  if (!value) return null;
  const match = dayPattern.exec(value);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function presentAnime<T extends AnimeRow>(item: T) {
  return {
    ...item,
    rating: plainScore(item.rating),
    tags: splitTags(item.tags),
  };
}

function toData(input: z.infer<typeof animeSchema>) {
  return {
    ...input,
    releasedAt: readDay(input.releasedAt),
    tags: joinTags(input.tags),
  };
}

const router = Router();

router.get('/', async (req, res) => {
  const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
  const raw = typeof req.query.status === 'string' ? req.query.status : '';
  const status = statuses.find((item) => item === raw);
  const q = readQueryText(req.query.q);
  const where = {
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ title: { contains: q } }, { tags: { contains: q } }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.anime.findMany({ where, orderBy: order, skip, take: pageSize }),
    prisma.anime.count({ where }),
  ]);
  res.status(HttpStatusCodes.OK).json({ items: items.map(presentAnime), total, page, pageSize });
});

router.get('/:id', async (req, res) => {
  const id = readId(req.params.id);
  const item = await prisma.anime.findUnique({ where: { id } });
  if (!item) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这部番剧');
  res.status(HttpStatusCodes.OK).json(presentAnime(item));
});

router.post('/', requireAuth, async (req, res) => {
  const input = readBody(animeSchema, req.body);
  const item = await prisma.anime.create({ data: toData(input) });
  res.status(HttpStatusCodes.CREATED).json(presentAnime(item));
});

router.put('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(animeSchema, req.body);
  const existing = await prisma.anime.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这部番剧');
  if (existing.coverUrl !== input.coverUrl)
    await removeStored(existing.coverUrl);
  const item = await prisma.anime.update({ where: { id }, data: toData(input) });
  res.status(HttpStatusCodes.OK).json(presentAnime(item));
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.anime.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这部番剧');
  await removeStored(existing.coverUrl);
  await prisma.anime.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
