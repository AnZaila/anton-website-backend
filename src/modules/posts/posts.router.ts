import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId, readPage, readQueryText } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { mediaUrl } from '#src/lib/schemas.ts';
import { slugify } from '#src/lib/slug.ts';
import { hasPermission } from '#src/lib/access.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

const postSchema = z.object({
  title: z.string().trim().min(1, { error: '写一个标题' }).max(160),
  slug: z.string().trim().max(180).default(''),
  summary: z.string().trim().min(1, { error: '写一句摘要' }).max(400),
  content: z.string().trim().min(1, { error: '写正文' }).max(100_000),
  coverUrl: mediaUrl,
  category: z.string().trim().min(1, { error: '写一个分类' }).max(40),
  kind: z.enum(['life', 'work'], { error: '选生活或工作' }),
  published: z.boolean({ error: '需要说明是否公开' }),
});

const listSelect = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  coverUrl: true,
  category: true,
  kind: true,
  published: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

function readKind(value: unknown) {
  const kind = readQueryText(value);
  return kind === 'life' || kind === 'work' ? kind : '';
}

async function uniqueSlug(
  preferred: string,
  ignoreId?: string,
): Promise<string> {
  const base = slugify(preferred).slice(0, 160);
  let slug = base;
  let n = 2;
  for (;;) {
    const existing = await prisma.post.findUnique({ where: { slug } });
    if (!existing || existing.id === ignoreId) return slug;
    slug = `${base.slice(0, 150)}-${n}`;
    n += 1;
    if (n > 40) return `${base.slice(0, 140)}-${Date.now().toString(36)}`;
  }
}

const router = Router();

router.get('/categories', requirePermission('posts:view', 'posts:write'), async (req, res) => {
  const includeDrafts =
    req.query.all === '1' && (await hasPermission(req.header('authorization'), 'posts:write'));
  const rows = await prisma.post.findMany({
    where: {
      ...(includeDrafts ? {} : { published: true }),
      category: { not: '' },
    },
    distinct: ['category'],
    select: { category: true },
    orderBy: { category: 'asc' },
  });
  res.status(HttpStatusCodes.OK).json(rows.map((row) => row.category));
});

router.get('/', requirePermission('posts:view', 'posts:write'), async (req, res) => {
  const includeDrafts =
    req.query.all === '1' && (await hasPermission(req.header('authorization'), 'posts:write'));
  const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
  const q = readQueryText(req.query.q);
  const kind = readKind(req.query.kind);
  const category = readQueryText(req.query.category);
  const where = {
    ...(includeDrafts ? {} : { published: true }),
    ...(kind ? { kind } : {}),
    ...(category ? { category } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q } },
            { summary: { contains: q } },
            { category: { contains: q } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.post.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
      select: listSelect,
    }),
    prisma.post.count({ where }),
  ]);
  res.status(HttpStatusCodes.OK).json({ items, total, page, pageSize });
});

router.get('/:id', requirePermission('posts:view', 'posts:write'), async (req, res) => {
  const id = readId(req.params.id);
  const post = await prisma.post.findUnique({ where: { id } });
  const canWrite = await hasPermission(req.header('authorization'), 'posts:write');
  if (!post || (!post.published && !canWrite)) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  }
  res.status(HttpStatusCodes.OK).json(post);
});

router.post('/', requireAuth, requirePermission('posts:write'), async (req, res) => {
  const input = readBody(postSchema, req.body);
  const slug = await uniqueSlug(input.slug || input.title);
  const post = await prisma.post.create({
    data: {
      title: input.title,
      slug,
      summary: input.summary,
      content: input.content,
      coverUrl: input.coverUrl,
      category: input.category,
      kind: input.kind,
      published: input.published,
      publishedAt: new Date(),
    },
  });
  res.status(HttpStatusCodes.CREATED).json(post);
});

router.put('/:id', requireAuth, requirePermission('posts:write'), async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(postSchema, req.body);
  const existing = await prisma.post.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  const slug = await uniqueSlug(input.slug || input.title, id);
  if (existing.coverUrl !== input.coverUrl)
    await removeStored(existing.coverUrl);
  const post = await prisma.post.update({
    where: { id },
    data: {
      title: input.title,
      slug,
      summary: input.summary,
      content: input.content,
      coverUrl: input.coverUrl,
      category: input.category,
      kind: input.kind,
      published: input.published,
      publishedAt:
        input.published && !existing.published
          ? new Date()
          : existing.publishedAt,
    },
  });
  res.status(HttpStatusCodes.OK).json(post);
});

router.delete('/:id', requireAuth, requirePermission('posts:write'), async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.post.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  await removeStored(existing.coverUrl);
  await prisma.post.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
