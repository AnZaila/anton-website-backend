import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { mediaUrl, sortOrder } from '#src/lib/schemas.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const dayPattern = /^(\d{4})-(\d{2})-(\d{2})$/;

const placeSchema = z.object({
  name: z.string().trim().min(1, { error: '写一个地名' }).max(80),
  note: z.string().trim().max(400, { error: '备注太长' }),
  latitude: z
    .number({ error: '纬度需要是数字' })
    .min(-90, { error: '纬度超出范围' })
    .max(90, { error: '纬度超出范围' }),
  longitude: z
    .number({ error: '经度需要是数字' })
    .min(-180, { error: '经度超出范围' })
    .max(180, { error: '经度超出范围' }),
  visitedAt: z
    .string()
    .trim()
    .regex(dayPattern, { error: '日期不正确' })
    .nullable(),
  images: z.array(mediaUrl).max(12, { error: '最多 12 张图片' }),
  sortOrder,
});

function round6(value: number) {
  return Math.round(value * 1e6) / 1e6;
}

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

function present<T extends { images: string }>(item: T) {
  return { ...item, images: parseImages(item.images) };
}

function toData(input: z.infer<typeof placeSchema>) {
  return {
    name: input.name,
    note: input.note,
    latitude: round6(input.latitude),
    longitude: round6(input.longitude),
    visitedAt: readDay(input.visitedAt),
    images: JSON.stringify(input.images),
    sortOrder: input.sortOrder,
  };
}

const order = [
  { sortOrder: 'asc' as const },
  { visitedAt: 'desc' as const },
  { id: 'desc' as const },
];

const router = Router();

router.get('/', async (_req, res) => {
  const items = await prisma.place.findMany({ orderBy: order });
  res.status(HttpStatusCodes.OK).json({ items: items.map(present) });
});

router.post('/', requireAuth, async (req, res) => {
  const input = readBody(placeSchema, req.body);
  const item = await prisma.place.create({ data: toData(input) });
  res.status(HttpStatusCodes.CREATED).json(present(item));
});

router.put('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(placeSchema, req.body);
  const existing = await prisma.place.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个地方');
  const next = new Set(input.images);
  for (const url of parseImages(existing.images)) {
    if (!next.has(url)) await removeStored(url);
  }
  const item = await prisma.place.update({ where: { id }, data: toData(input) });
  res.status(HttpStatusCodes.OK).json(present(item));
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.place.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个地方');
  for (const url of parseImages(existing.images)) await removeStored(url);
  await prisma.place.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
