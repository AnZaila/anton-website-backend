import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import type { PublicUser } from '#src/lib/access.ts';
import { readBody, readId, readPage } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const LIKE_TYPES = ['post_like', 'comment_like'] as const;
const COMMENT_TYPES = ['post_comment', 'comment_reply'] as const;

const readAllSchema = z
  .object({
    category: z.enum(['all', 'likes', 'comments']).optional(),
  })
  .optional();

const actorSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarConfig: true,
  roleCode: true,
} as const;

const postSelect = {
  id: true,
  title: true,
  coverUrl: true,
} as const;

function presentNotification(row: {
  id: string;
  type: string;
  excerpt: string;
  readAt: Date | null;
  createdAt: Date;
  commentId: string | null;
  actor: {
    id: string;
    username: string;
    displayName: string;
    avatarConfig: string;
    roleCode: string;
  };
  post: {
    id: string;
    title: string;
    coverUrl: string;
  } | null;
}) {
  return {
    id: row.id,
    type: row.type,
    excerpt: row.excerpt,
    read: Boolean(row.readAt),
    createdAt: row.createdAt.toISOString(),
    commentId: row.commentId,
    actor: {
      id: row.actor.id,
      username: row.actor.username,
      displayName: row.actor.displayName || row.actor.username,
      avatarConfig: row.actor.avatarConfig ?? '',
      roleCode: row.actor.roleCode,
    },
    post: row.post
      ? {
          id: row.post.id,
          title: row.post.title,
          coverUrl: row.post.coverUrl,
        }
      : null,
  };
}

async function unreadStats(recipientId: string) {
  const [unreadCount, unreadLikes, unreadComments] = await Promise.all([
    prisma.notification.count({ where: { recipientId, readAt: null } }),
    prisma.notification.count({
      where: { recipientId, readAt: null, type: { in: [...LIKE_TYPES] } },
    }),
    prisma.notification.count({
      where: { recipientId, readAt: null, type: { in: [...COMMENT_TYPES] } },
    }),
  ]);
  return { unreadCount, unreadLikes, unreadComments };
}

const router = Router();

// Lightweight polling summary + newest unread item for Douyin-style live toast
router.get('/summary', requireAuth, async (_req, res) => {
  const caller = res.locals.user as PublicUser;
  const [stats, latestRow] = await Promise.all([
    unreadStats(caller.id),
    prisma.notification.findFirst({
      where: { recipientId: caller.id, readAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        actor: { select: actorSelect },
        post: { select: postSelect },
      },
    }),
  ]);
  res.status(HttpStatusCodes.OK).json({
    ...stats,
    latest: latestRow ? presentNotification(latestRow) : null,
  });
});

// Paginated notification feed with category filter (all | likes | comments)
router.get('/', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';

  const typeFilter =
    category === 'likes'
      ? { type: { in: [...LIKE_TYPES] } }
      : category === 'comments'
        ? { type: { in: [...COMMENT_TYPES] } }
        : {};

  const where = {
    recipientId: caller.id,
    ...typeFilter,
  };

  const [rows, total, stats] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
      include: {
        actor: { select: actorSelect },
        post: { select: postSelect },
      },
    }),
    prisma.notification.count({ where }),
    unreadStats(caller.id),
  ]);

  res.status(HttpStatusCodes.OK).json({
    items: rows.map(presentNotification),
    total,
    page,
    pageSize,
    ...stats,
  });
});

// Mark all notifications (or a category) as read
router.post('/read-all', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const body = readBody(readAllSchema, req.body ?? {});
  const category = body?.category ?? 'all';
  const typeFilter =
    category === 'likes'
      ? { type: { in: [...LIKE_TYPES] } }
      : category === 'comments'
        ? { type: { in: [...COMMENT_TYPES] } }
        : {};

  await prisma.notification.updateMany({
    where: { recipientId: caller.id, readAt: null, ...typeFilter },
    data: { readAt: new Date() },
  });
  const stats = await unreadStats(caller.id);
  res.status(HttpStatusCodes.OK).json(stats);
});

// Mark single notification as read
router.post('/:id/read', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const id = readId(req.params.id);
  const existing = await prisma.notification.findUnique({
    where: { id },
    select: { id: true, recipientId: true, readAt: true },
  });
  if (!existing || existing.recipientId !== caller.id) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '通知不存在');
  }
  if (!existing.readAt) {
    await prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }
  const stats = await unreadStats(caller.id);
  res.status(HttpStatusCodes.OK).json({ id, read: true, ...stats });
});

// Delete/dismiss a notification
router.delete('/:id', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const id = readId(req.params.id);
  const existing = await prisma.notification.findUnique({
    where: { id },
    select: { id: true, recipientId: true },
  });
  if (!existing || existing.recipientId !== caller.id) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '通知不存在');
  }
  await prisma.notification.delete({ where: { id } });
  const stats = await unreadStats(caller.id);
  res.status(HttpStatusCodes.OK).json({ id, deleted: true, ...stats });
});

export default router;
