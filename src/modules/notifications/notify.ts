import { prisma } from '#src/lib/prisma.ts';

function clip(text: string, max = 140) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

async function activeAdminIds(excludeUserId: string): Promise<string[]> {
  const admins = await prisma.user.findMany({
    where: {
      roleCode: 'admin',
      active: true,
      id: { not: excludeUserId },
    },
    select: { id: true },
  });
  return admins.map((a) => a.id);
}

async function upsertLikeNotification(params: {
  recipientId: string;
  actorId: string;
  type: 'post_like' | 'comment_like';
  postId: string;
  commentId?: string | null;
  excerpt?: string;
}) {
  if (params.recipientId === params.actorId) return;
  const existing = await prisma.notification.findFirst({
    where: {
      recipientId: params.recipientId,
      actorId: params.actorId,
      type: params.type,
      postId: params.postId,
      commentId: params.commentId ?? null,
    },
    select: { id: true },
  });
  if (existing) {
    await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: null, createdAt: new Date(), excerpt: clip(params.excerpt ?? '') },
    });
    return;
  }
  await prisma.notification.create({
    data: {
      recipientId: params.recipientId,
      actorId: params.actorId,
      type: params.type,
      postId: params.postId,
      commentId: params.commentId ?? null,
      excerpt: clip(params.excerpt ?? ''),
    },
  });
}

export async function notifyPostLike(actorId: string, postId: string) {
  try {
    const adminIds = await activeAdminIds(actorId);
    await Promise.all(
      adminIds.map((recipientId) =>
        upsertLikeNotification({
          recipientId,
          actorId,
          type: 'post_like',
          postId,
        }),
      ),
    );
  } catch {
    // Non-blocking notification failure
  }
}

export async function removePostLikeNotification(actorId: string, postId: string) {
  try {
    await prisma.notification.deleteMany({
      where: {
        actorId,
        type: 'post_like',
        postId,
      },
    });
  } catch {
    // Non-blocking
  }
}

export async function notifyCommentLike(params: {
  actorId: string;
  recipientId: string;
  postId: string;
  commentId: string;
  content: string;
}) {
  try {
    await upsertLikeNotification({
      recipientId: params.recipientId,
      actorId: params.actorId,
      type: 'comment_like',
      postId: params.postId,
      commentId: params.commentId,
      excerpt: params.content,
    });
  } catch {
    // Non-blocking
  }
}

export async function removeCommentLikeNotification(actorId: string, commentId: string) {
  try {
    await prisma.notification.deleteMany({
      where: {
        actorId,
        type: 'comment_like',
        commentId,
      },
    });
  } catch {
    // Non-blocking
  }
}

export async function notifyCommentCreated(params: {
  actorId: string;
  postId: string;
  commentId: string;
  parentId: string | null;
  parentAuthorId?: string | null;
  replyToUserId?: string | null;
  content: string;
}) {
  try {
    const excerpt = clip(params.content);
    const recipients = new Map<string, 'post_comment' | 'comment_reply'>();

    if (params.parentId) {
      if (params.replyToUserId && params.replyToUserId !== params.actorId) {
        recipients.set(params.replyToUserId, 'comment_reply');
      }
      if (
        params.parentAuthorId &&
        params.parentAuthorId !== params.actorId &&
        !recipients.has(params.parentAuthorId)
      ) {
        recipients.set(params.parentAuthorId, 'comment_reply');
      }
    } else {
      const adminIds = await activeAdminIds(params.actorId);
      for (const adminId of adminIds) {
        recipients.set(adminId, 'post_comment');
      }
    }

    if (recipients.size === 0) return;

    await prisma.notification.createMany({
      data: [...recipients.entries()].map(([recipientId, type]) => ({
        recipientId,
        actorId: params.actorId,
        type,
        postId: params.postId,
        commentId: params.commentId,
        excerpt,
      })),
    });
  } catch {
    // Non-blocking
  }
}
