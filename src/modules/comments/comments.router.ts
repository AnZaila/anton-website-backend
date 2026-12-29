import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { hasPermission, resolveCaller, type PublicUser } from '#src/lib/access.ts';
import { readBody, readId, readPage, readQueryText } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';
import {
  notifyCommentCreated,
  notifyCommentLike,
  removeCommentLikeNotification,
} from '#src/modules/notifications/notify.ts';

const createCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, { error: '评论内容不能为空' })
    .max(1000, { error: '评论最多 1000 字' }),
  parentId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    .nullable()
    .optional(),
  replyToUserId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    .nullable()
    .optional(),
});

const authorSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarConfig: true,
  roleCode: true,
} as const;

type AuthorRow = {
  id: string;
  username: string;
  displayName: string;
  avatarConfig: string;
  roleCode: string;
};

function presentAuthor(u: AuthorRow) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName || u.username,
    avatarConfig: u.avatarConfig ?? '',
    roleCode: u.roleCode,
  };
}

const router = Router();

// Admin comment moderation list (all / active / deleted)
router.get(
  '/manage',
  requireAuth,
  requirePermission('comments:view', 'comments:write'),
  async (req, res) => {
    const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
    const q = readQueryText(req.query.q);
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';

    const filters = [
      ...(status === 'active' ? [{ deletedAt: null }] : []),
      ...(status === 'deleted' ? [{ deletedAt: { not: null } }] : []),
      ...(q
        ? [
            {
              OR: [
                { content: { contains: q } },
                { user: { username: { contains: q } } },
                { user: { displayName: { contains: q } } },
                { post: { title: { contains: q } } },
              ],
            },
          ]
        : []),
    ];
    const where = filters.length > 0 ? { AND: filters } : {};

    const [rows, total] = await Promise.all([
      prisma.comment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: {
          user: { select: authorSelect },
          replyToUser: { select: authorSelect },
          post: { select: { id: true, title: true } },
          _count: { select: { likes: true, replies: { where: { deletedAt: null } } } },
        },
      }),
      prisma.comment.count({ where }),
    ]);

    res.status(HttpStatusCodes.OK).json({
      items: rows.map((row) => ({
        id: row.id,
        postId: row.post.id,
        postTitle: row.post.title,
        parentId: row.parentId,
        content: row.content,
        deleted: Boolean(row.deletedAt),
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        author: presentAuthor(row.user),
        replyToUser: row.replyToUser ? presentAuthor(row.replyToUser) : null,
        likeCount: row._count.likes,
        replyCount: row._count.replies,
      })),
      total,
      page,
      pageSize,
    });
  },
);

// Public comment tree for a post (2-level: top-level comments + flat replies)
router.get('/post/:postId', async (req, res) => {
  const postId = readId(req.params.postId);
  const header = req.header('authorization');
  const [{ user }, canModerate] = await Promise.all([
    resolveCaller(header),
    hasPermission(header, 'comments:write'),
  ]);

  const rows = await prisma.comment.findMany({
    where: { postId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      user: { select: authorSelect },
      replyToUser: { select: authorSelect },
      _count: { select: { likes: true } },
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

  type PresentedComment = {
    id: string;
    postId: string;
    parentId: string | null;
    content: string;
    deleted: boolean;
    createdAt: string;
    author: ReturnType<typeof presentAuthor>;
    replyToUser: ReturnType<typeof presentAuthor> | null;
    likeCount: number;
    liked: boolean;
    canDelete: boolean;
    replies: PresentedComment[];
  };

  const map = new Map<string, PresentedComment>();
  const roots: PresentedComment[] = [];

  for (const row of rows) {
    const isDeleted = Boolean(row.deletedAt);
    const likesArr = (row as typeof row & { likes?: { userId: string }[] }).likes;
    const item: PresentedComment = {
      id: row.id,
      postId: row.postId,
      parentId: row.parentId,
      content: isDeleted ? '' : row.content,
      deleted: isDeleted,
      createdAt: row.createdAt.toISOString(),
      author: presentAuthor(row.user),
      replyToUser: row.replyToUser ? presentAuthor(row.replyToUser) : null,
      likeCount: row._count.likes,
      liked: Boolean(likesArr && likesArr.length > 0),
      canDelete: !isDeleted && Boolean(user && (user.id === row.userId || canModerate)),
      replies: [],
    };
    map.set(item.id, item);
  }

  for (const item of map.values()) {
    if (item.parentId && map.has(item.parentId)) {
      if (!item.deleted) {
        map.get(item.parentId)!.replies.push(item);
      }
    } else if (!item.parentId) {
      roots.push(item);
    }
  }

  // Keep a soft-deleted root comment ONLY if it still has active replies
  const visibleRoots = roots
    .filter((root) => !root.deleted || root.replies.length > 0)
    .reverse(); // newest top-level comments first

  const totalCount = rows.filter((r) => !r.deletedAt).length;
  res.status(HttpStatusCodes.OK).json({
    items: visibleRoots,
    total: totalCount,
  });
});

// Post a new comment or reply
router.post('/post/:postId', requireAuth, async (req, res) => {
  const postId = readId(req.params.postId);
  const caller = res.locals.user as PublicUser;
  const input = readBody(createCommentSchema, req.body);

  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, published: true },
  });
  if (!post || !post.published) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这篇帖子');
  }

  let rootParentId: string | null = null;
  let parentAuthorId: string | null = null;
  let replyToUserId: string | null = input.replyToUserId ?? null;

  if (input.parentId) {
    const parent = await prisma.comment.findUnique({
      where: { id: input.parentId },
      select: { id: true, postId: true, parentId: true, userId: true, deletedAt: true },
    });
    if (!parent || parent.postId !== postId || parent.deletedAt) {
      throw new RouteError(HttpStatusCodes.BAD_REQUEST, '被回复的评论不存在或已删除');
    }
    // Flatten nested replies under the root comment while preserving @replyToUserId
    rootParentId = parent.parentId ?? parent.id;
    parentAuthorId = parent.userId;
    if (!replyToUserId) {
      replyToUserId = parent.userId;
    }
  }

  const created = await prisma.comment.create({
    data: {
      postId,
      userId: caller.id,
      parentId: rootParentId,
      replyToUserId,
      content: input.content,
    },
    include: {
      user: { select: authorSelect },
      replyToUser: { select: authorSelect },
    },
  });

  void notifyCommentCreated({
    actorId: caller.id,
    postId,
    commentId: created.id,
    parentId: rootParentId,
    parentAuthorId,
    replyToUserId,
    content: input.content,
  });

  res.status(HttpStatusCodes.CREATED).json({
    id: created.id,
    postId: created.postId,
    parentId: created.parentId,
    content: created.content,
    deleted: false,
    createdAt: created.createdAt.toISOString(),
    author: presentAuthor(created.user),
    replyToUser: created.replyToUser ? presentAuthor(created.replyToUser) : null,
    likeCount: 0,
    liked: false,
    canDelete: true,
    replies: [],
  });
});

// Toggle like on a comment
router.post('/:id/like', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const caller = res.locals.user as PublicUser;
  const comment = await prisma.comment.findUnique({
    where: { id },
    select: { id: true, postId: true, userId: true, content: true, deletedAt: true },
  });
  if (!comment || comment.deletedAt) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '评论不存在或已删除');
  }
  const existing = await prisma.commentLike.findUnique({
    where: { commentId_userId: { commentId: id, userId: caller.id } },
  });
  if (existing) {
    await prisma.commentLike.delete({
      where: { commentId_userId: { commentId: id, userId: caller.id } },
    });
    void removeCommentLikeNotification(caller.id, id);
  } else {
    await prisma.commentLike.create({
      data: { commentId: id, userId: caller.id },
    });
    void notifyCommentLike({
      actorId: caller.id,
      recipientId: comment.userId,
      postId: comment.postId,
      commentId: id,
      content: comment.content,
    });
  }
  const likeCount = await prisma.commentLike.count({ where: { commentId: id } });
  res.status(HttpStatusCodes.OK).json({ liked: !existing, likeCount });
});

// Soft-delete a comment (allowed for comment author OR admin with comments:write)
router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const caller = res.locals.user as PublicUser;
  const comment = await prisma.comment.findUnique({
    where: { id },
    select: { id: true, userId: true, deletedAt: true },
  });
  if (!comment) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '评论不存在');
  }
  const isAuthor = comment.userId === caller.id;
  const canModerate =
    caller.roleCode === 'admin' ||
    (await hasPermission(req.header('authorization'), 'comments:write'));
  if (!isAuthor && !canModerate) {
    throw new RouteError(HttpStatusCodes.FORBIDDEN, '仅评论本人或管理员可删除');
  }
  if (!comment.deletedAt) {
    await prisma.comment.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: caller.id },
    });
  }
  res.status(HttpStatusCodes.OK).json({ id, deleted: true });
});

// Admin restore a soft-deleted comment
router.post('/:id/restore', requireAuth, requirePermission('comments:write'), async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.comment.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '评论不存在');
  }
  await prisma.comment.update({
    where: { id },
    data: { deletedAt: null, deletedBy: null },
  });
  res.status(HttpStatusCodes.OK).json({ id, deleted: false });
});

export default router;
