import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId, readPage, readQueryText } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { mediaUrl } from '#src/lib/schemas.ts';
import { slugify } from '#src/lib/slug.ts';
import { joinTags, splitTags } from '#src/lib/tags.ts';
import { hasPermission, resolveCaller, type PublicUser } from '#src/lib/access.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';
import { notifyPostLike, removePostLikeNotification } from '#src/modules/notifications/notify.ts';

const postSchema = z.object({
  title: z.string().trim().min(1, { error: '写一个标题' }).max(160),
  slug: z.string().trim().max(180).default(''),
  summary: z.string().trim().min(1, { error: '写一句摘要' }).max(400),
  content: z.string().trim().min(1, { error: '写正文' }).max(100_000),
  coverUrl: mediaUrl,
  tags: z.array(z.string().trim().min(1).max(24)).max(12),
  published: z.boolean({ error: '需要说明是否公开' }),
});

const listSelect = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  coverUrl: true,
  tags: true,
  published: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

function toPost<T extends { tags: string }>(row: T) {
  return { ...row, tags: splitTags(row.tags) };
}

function tagFilter(tag: string) {
  return {
    OR: [
      { tags: tag },
      { tags: { startsWith: `${tag}, ` } },
      { tags: { endsWith: `, ${tag}` } },
      { tags: { contains: `, ${tag}, ` } },
    ],
  };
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

router.get('/', requirePermission('posts:view', 'posts:write'), async (req, res) => {
  const includeDrafts =
    req.query.all === '1' && (await hasPermission(req.header('authorization'), 'posts:write'));
  const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
  const q = readQueryText(req.query.q);
  const tag = readQueryText(req.query.tag);
  const filters = [
    ...(includeDrafts ? [] : [{ published: true }]),
    ...(tag ? [tagFilter(tag)] : []),
    ...(q
      ? [
          {
            OR: [
              { title: { contains: q } },
              { summary: { contains: q } },
              { tags: { contains: q } },
            ],
          },
        ]
      : []),
  ];
  const where = filters.length > 0 ? { AND: filters } : {};
  const { user } = await resolveCaller(req.header('authorization'));
  const [items, total, tagRows] = await Promise.all([
    prisma.post.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
      select: {
        ...listSelect,
        _count: {
          select: {
            likes: true,
            comments: { where: { deletedAt: null } },
          },
        },
        ...(user
          ? {
              likes: {
                where: { userId: user.id },
                select: { userId: true },
              },
            }
          : {}),
      },
    }),
    prisma.post.count({ where }),
    prisma.post.findMany({
      where: includeDrafts ? {} : { published: true },
      select: { tags: true },
    }),
  ]);
  const tags = [...new Set(tagRows.flatMap((row) => splitTags(row.tags)))];
  res.status(HttpStatusCodes.OK).json({
    items: items.map((row) => {
      const { _count, likes, ...rest } = row as typeof row & { likes?: { userId: string }[] };
      return {
        ...toPost(rest),
        likeCount: _count.likes,
        commentCount: _count.comments,
        liked: Boolean(likes && likes.length > 0),
      };
    }),
    total,
    page,
    pageSize,
    tags,
  });
});

router.get('/:id', requirePermission('posts:view', 'posts:write'), async (req, res) => {
  const id = readId(req.params.id);
  const header = req.header('authorization');
  const [{ user }, canWrite] = await Promise.all([
    resolveCaller(header),
    hasPermission(header, 'posts:write'),
  ]);
  const post = await prisma.post.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          likes: true,
          comments: { where: { deletedAt: null } },
        },
      },
      ...(user
        ? {
            likes: {
              where: { userId: user.id },
              select: { userId: true },
            },
          }
        : {}),
    },
  });
  if (!post || (!post.published && !canWrite)) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  }
  const { _count, likes, ...rest } = post as typeof post & { likes?: { userId: string }[] };
  res.status(HttpStatusCodes.OK).json({
    ...toPost(rest),
    likeCount: _count.likes,
    commentCount: _count.comments,
    liked: Boolean(likes && likes.length > 0),
  });
});

router.post('/:id/like', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const caller = res.locals.user as PublicUser;
  const post = await prisma.post.findUnique({ where: { id }, select: { id: true, published: true } });
  if (!post || !post.published) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  }
  const existing = await prisma.postLike.findUnique({
    where: { postId_userId: { postId: id, userId: caller.id } },
  });
  if (existing) {
    await prisma.postLike.delete({
      where: { postId_userId: { postId: id, userId: caller.id } },
    });
    void removePostLikeNotification(caller.id, id);
  } else {
    await prisma.postLike.create({
      data: { postId: id, userId: caller.id },
    });
    void notifyPostLike(caller.id, id);
  }
  const likeCount = await prisma.postLike.count({ where: { postId: id } });
  res.status(HttpStatusCodes.OK).json({ liked: !existing, likeCount });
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
      tags: joinTags(input.tags),
      published: input.published,
      publishedAt: new Date(),
    },
  });
  res.status(HttpStatusCodes.CREATED).json(toPost(post));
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
      tags: joinTags(input.tags),
      published: input.published,
      publishedAt:
        input.published && !existing.published
          ? new Date()
          : existing.publishedAt,
    },
  });
  res.status(HttpStatusCodes.OK).json(toPost(post));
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
