import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId, readPage } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { mediaUrl } from '#src/lib/schemas.ts';
import { slugify } from '#src/lib/slug.ts';
import { readAdminToken } from '#src/lib/token.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const postSchema = z.object({
  title: z.string().trim().min(1, { error: '写一个标题' }).max(160),
  slug: z.string().trim().max(180).default(''),
  summary: z.string().trim().min(1, { error: '写一句摘要' }).max(400),
  content: z.string().trim().min(1, { error: '写正文' }).max(100_000),
  coverUrl: mediaUrl,
  published: z.boolean({ error: '需要说明是否公开' }),
});

const listSelect = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  coverUrl: true,
  published: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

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

router.get('/', async (req, res) => {
  const includeDrafts =
    req.query.all === '1' && readAdminToken(req.header('authorization'));
  const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
  const where = includeDrafts ? {} : { published: true };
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

router.get('/id/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const post = await prisma.post.findUnique({ where: { id } });
  if (!post) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  res.status(HttpStatusCodes.OK).json(post);
});

router.get('/:slug', async (req, res) => {
  const slug = String(req.params.slug ?? '');
  const post = await prisma.post.findUnique({ where: { slug } });
  const authed = readAdminToken(req.header('authorization'));
  if (!post || (!post.published && !authed)) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  }
  res.status(HttpStatusCodes.OK).json(post);
});

router.post('/', requireAuth, async (req, res) => {
  const input = readBody(postSchema, req.body);
  const slug = await uniqueSlug(input.slug || input.title);
  const post = await prisma.post.create({
    data: {
      title: input.title,
      slug,
      summary: input.summary,
      content: input.content,
      coverUrl: input.coverUrl,
      published: input.published,
      publishedAt: new Date(),
    },
  });
  res.status(HttpStatusCodes.CREATED).json(post);
});

router.put('/:id', requireAuth, async (req, res) => {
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
      published: input.published,
      publishedAt:
        input.published && !existing.published
          ? new Date()
          : existing.publishedAt,
    },
  });
  res.status(HttpStatusCodes.OK).json(post);
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.post.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  await removeStored(existing.coverUrl);
  await prisma.post.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
