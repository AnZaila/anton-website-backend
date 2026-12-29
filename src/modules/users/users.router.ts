import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import type { PublicUser } from '#src/lib/access.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { hashPassword } from '#src/lib/password.ts';
import { prisma } from '#src/lib/prisma.ts';
import { isRegistrationEnabled, setRegistrationEnabled } from '#src/lib/settings.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

const settingsSchema = z.object({
  registrationEnabled: z.boolean({ error: '开关需要是布尔值' }),
});

const patchUserSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  roleCode: z.string().trim().min(1).max(40).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6, { error: '密码至少 6 位' }).max(128).optional(),
});

function parseJsonCount(raw: string | undefined): number {
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

const router = Router();

router.get('/profile/:username', async (req, res) => {
  const username = String(req.params.username ?? '').trim().toLowerCase();
  if (!username) throw new RouteError(HttpStatusCodes.NOT_FOUND, '用户不存在');
  const user = await prisma.user.findUnique({
    where: { username },
    include: { pinyinProgress: true },
  });
  if (!user || !user.active) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '用户不存在');
  }
  const [commentsCount, likesReceived, postLikesCount, recentComments] = await Promise.all([
    prisma.comment.count({ where: { userId: user.id, deletedAt: null } }),
    prisma.commentLike.count({ where: { comment: { userId: user.id, deletedAt: null } } }),
    prisma.postLike.count({ where: { userId: user.id } }),
    prisma.comment.findMany({
      where: { userId: user.id, deletedAt: null, post: { published: true } },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        post: { select: { id: true, title: true } },
        _count: { select: { likes: true } },
      },
    }),
  ]);
  res.status(HttpStatusCodes.OK).json({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName || user.username,
      bio: user.bio ?? '',
      avatarConfig: user.avatarConfig ?? '',
      roleCode: user.roleCode,
      createdAt: user.createdAt.toISOString(),
    },
    stats: {
      commentsCount,
      likesReceived,
      postLikesCount,
      pinyinXp: user.pinyinProgress?.xp ?? 0,
      pinyinLessons: parseJsonCount(user.pinyinProgress?.completedLessons),
      pinyinBestWpm: user.pinyinProgress?.typingBestWpm ?? 0,
    },
    recentComments: recentComments.map((c) => ({
      id: c.id,
      postId: c.post.id,
      postTitle: c.post.title,
      content: c.content,
      likeCount: c._count.likes,
      createdAt: c.createdAt.toISOString(),
    })),
  });
});

router.get('/', requireAuth, requirePermission('users:view', 'users:write'), async (_req, res) => {
  const [rows, registrationEnabled] = await Promise.all([
    prisma.user.findMany({
      include: { pinyinProgress: true },
      orderBy: [{ createdAt: 'asc' }],
    }),
    isRegistrationEnabled(),
  ]);
  res.status(HttpStatusCodes.OK).json({
    registrationEnabled,
    items: rows.map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName || u.username,
      email: u.email ?? '',
      avatarConfig: u.avatarConfig ?? '',
      roleCode: u.roleCode,
      active: u.active,
      createdAt: u.createdAt.toISOString(),
      pinyinXp: u.pinyinProgress?.xp ?? 0,
      pinyinLessons: parseJsonCount(u.pinyinProgress?.completedLessons),
      pinyinBestWpm: u.pinyinProgress?.typingBestWpm ?? 0,
    })),
  });
});

router.put('/settings', requireAuth, requirePermission('users:write'), async (req, res) => {
  const { registrationEnabled } = readBody(settingsSchema, req.body);
  const next = await setRegistrationEnabled(registrationEnabled);
  res.status(HttpStatusCodes.OK).json({ registrationEnabled: next });
});

router.patch('/:id', requireAuth, requirePermission('users:write'), async (req, res) => {
  const id = readId(req.params.id);
  const caller = res.locals.user as PublicUser;
  const input = readBody(patchUserSchema, req.body);

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new RouteError(HttpStatusCodes.NOT_FOUND, '用户不存在');

  if (caller.id === id) {
    if (input.active === false) {
      throw new RouteError(HttpStatusCodes.BAD_REQUEST, '不能停用当前登录账号');
    }
    if (input.roleCode && input.roleCode !== 'admin') {
      throw new RouteError(HttpStatusCodes.BAD_REQUEST, '不能降低当前管理员角色');
    }
  }

  if (input.roleCode) {
    const role = await prisma.role.findUnique({ where: { code: input.roleCode } });
    if (!role) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '目标角色不存在');
  }

  const data: {
    displayName?: string;
    roleCode?: string;
    active?: boolean;
    passwordHash?: string;
  } = {};
  if (input.displayName !== undefined) data.displayName = input.displayName;
  if (input.roleCode !== undefined) data.roleCode = input.roleCode;
  if (input.active !== undefined) data.active = input.active;
  if (input.password !== undefined) data.passwordHash = hashPassword(input.password);

  const updated = await prisma.user.update({
    where: { id },
    data,
    include: { pinyinProgress: true },
  });

  res.status(HttpStatusCodes.OK).json({
    id: updated.id,
    username: updated.username,
    displayName: updated.displayName || updated.username,
    email: updated.email ?? '',
    avatarConfig: updated.avatarConfig ?? '',
    roleCode: updated.roleCode,
    active: updated.active,
    createdAt: updated.createdAt.toISOString(),
    pinyinXp: updated.pinyinProgress?.xp ?? 0,
    pinyinLessons: parseJsonCount(updated.pinyinProgress?.completedLessons),
    pinyinBestWpm: updated.pinyinProgress?.typingBestWpm ?? 0,
  });
});

router.delete('/:id', requireAuth, requirePermission('users:write'), async (req, res) => {
  const id = readId(req.params.id);
  const caller = res.locals.user as PublicUser;
  if (caller.id === id) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '不能删除当前登录账号');
  }
  await prisma.user.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
