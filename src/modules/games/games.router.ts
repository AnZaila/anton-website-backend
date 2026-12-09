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

const statuses = ['playing', 'finished', 'shelved', 'wishlist'] as const;
const dayPattern = /^(\d{4})-(\d{2})-(\d{2})$/;

const day = z.string().trim().regex(dayPattern, { error: '日期不正确' }).nullable();

const gameSchema = z.object({
  title: z.string().trim().min(1, { error: '写一个名字' }).max(160),
  coverUrl: mediaUrl,
  url: httpUrl,
  description: z.string().trim().max(5000),
  status: z.enum(statuses, { error: '状态不正确' }),
  platform: z.string().trim().max(80),
  rating: optionalScore,
  price: z.string().trim().max(40, { error: '价格太长' }),
  releasedAt: day,
  playedAt: day,
  developer: z.string().trim().max(120, { error: '开发商太长' }),
  publisher: z.string().trim().max(120, { error: '发行商太长' }),
  tags: z.array(z.string().trim().min(1).max(24)).max(12),
  images: z.array(mediaUrl).max(12, { error: '最多 12 张图片' }),
  sortOrder,
});

const order = [{ sortOrder: 'asc' as const }, { id: 'desc' as const }];

type GameRow = {
  rating: { toString(): string } | null;
  tags: string;
  images: string;
};

function readDay(value: string | null): Date | null {
  if (!value) return null;
  const match = dayPattern.exec(value);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function parseImages(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function presentGame<T extends GameRow>(item: T) {
  return {
    ...item,
    rating: plainScore(item.rating),
    tags: splitTags(item.tags),
    images: parseImages(item.images),
  };
}

function toData(input: z.infer<typeof gameSchema>) {
  return {
    title: input.title,
    coverUrl: input.coverUrl,
    url: input.url,
    description: input.description,
    status: input.status,
    platform: input.platform,
    rating: input.rating,
    price: input.price,
    releasedAt: readDay(input.releasedAt),
    playedAt: readDay(input.playedAt),
    developer: input.developer,
    publisher: input.publisher,
    tags: joinTags(input.tags),
    images: JSON.stringify(input.images),
    sortOrder: input.sortOrder,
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
    ...(q
      ? {
          OR: [
            { title: { contains: q } },
            { platform: { contains: q } },
            { tags: { contains: q } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.game.findMany({ where, orderBy: order, skip, take: pageSize }),
    prisma.game.count({ where }),
  ]);
  res.status(HttpStatusCodes.OK).json({ items: items.map(presentGame), total, page, pageSize });
});

router.get('/:id', async (req, res) => {
  const id = readId(req.params.id);
  const item = await prisma.game.findUnique({ where: { id } });
  if (!item) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个游戏');
  res.status(HttpStatusCodes.OK).json(presentGame(item));
});

router.post('/', requireAuth, async (req, res) => {
  const input = readBody(gameSchema, req.body);
  const item = await prisma.game.create({ data: toData(input) });
  res.status(HttpStatusCodes.CREATED).json(presentGame(item));
});

router.put('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(gameSchema, req.body);
  const existing = await prisma.game.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个游戏');
  if (existing.coverUrl !== input.coverUrl) await removeStored(existing.coverUrl);
  const next = new Set(input.images);
  for (const url of parseImages(existing.images)) {
    if (!next.has(url)) await removeStored(url);
  }
  const item = await prisma.game.update({ where: { id }, data: toData(input) });
  res.status(HttpStatusCodes.OK).json(presentGame(item));
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.game.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个游戏');
  await removeStored(existing.coverUrl);
  for (const url of parseImages(existing.images)) await removeStored(url);
  await prisma.game.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
