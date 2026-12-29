import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import { Env } from '#src/common/constants/env.constants.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { sessionOf, sessionOfRoles, type PublicUser } from '#src/lib/access.ts';
import { readBody } from '#src/lib/http.ts';
import { hashPassword, verifyPassword } from '#src/lib/password.ts';
import { prisma } from '#src/lib/prisma.ts';
import { isRegistrationEnabled } from '#src/lib/settings.ts';
import { signUserToken } from '#src/lib/token.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 12;

const attempts = new Map<string, { count: number; reset: number }>();

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, { error: '用户名至少 3 个字符' })
  .max(32, { error: '用户名最多 32 个字符' })
  .regex(/^[a-z0-9_.-]+$/, { error: '用户名仅支持字母、数字及 _ . -' });

const passwordSchema = z
  .string()
  .min(6, { error: '密码至少 6 位' })
  .max(128, { error: '密码过长' });

const loginSchema = z.object({
  username: z.string().trim().min(1, { error: '请输入用户名' }).max(80),
  password: z.string().min(1, { error: '请输入密码' }).max(128),
});

const registerSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  displayName: z.string().trim().max(40).optional(),
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .transform((v) => (v && v.length > 0 ? v.toLowerCase() : undefined))
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { error: '邮箱格式不正确' }),
});

const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, { error: '请输入当前密码' }).max(128),
  newPassword: passwordSchema,
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1, { error: '昵称不能为空' }).max(40).optional(),
  bio: z.string().trim().max(240, { error: '个人简介最多 240 字' }).optional(),
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .transform((v) => (v === undefined ? undefined : v.length > 0 ? v.toLowerCase() : null))
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { error: '邮箱格式不正确' }),
  avatarConfig: z
    .string()
    .max(2000, { error: '头像配置过长' })
    .optional()
    .refine(
      (v) => {
        if (!v) return true;
        try {
          const parsed = JSON.parse(v) as unknown;
          return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
        } catch {
          return false;
        }
      },
      { error: '头像配置格式不正确' },
    ),
});

function limited(ip: string): boolean {
  const now = Date.now();
  const slot = attempts.get(ip);
  if (!slot || slot.reset < now) {
    attempts.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  slot.count += 1;
  return slot.count > MAX_TRIES;
}

function presentUser(row: {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  bio: string;
  avatarConfig: string;
  roleCode: string;
}): PublicUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName || row.username,
    email: row.email ?? '',
    bio: row.bio ?? '',
    avatarConfig: row.avatarConfig ?? '',
    roleCode: row.roleCode,
  };
}

async function ensureAdminBootstrapped() {
  const count = await prisma.user.count({ where: { roleCode: 'admin' } });
  if (count > 0) return;
  const initialPassword = (Env.ADMIN_KEY ?? '').trim() || 'admin123456';
  await prisma.user.upsert({
    where: { username: 'admin' },
    update: { roleCode: 'admin', active: true },
    create: {
      username: 'admin',
      displayName: '管理员',
      passwordHash: hashPassword(initialPassword),
      roleCode: 'admin',
      active: true,
    },
  });
}

const router = Router();

router.get('/config', async (_req, res) => {
  res.status(HttpStatusCodes.OK).json({
    registrationEnabled: await isRegistrationEnabled(),
  });
});

router.post('/register', async (req, res) => {
  const ip = req.ip ?? 'local';
  if (limited(ip)) {
    throw new RouteError(HttpStatusCodes.TOO_MANY_REQUESTS, '操作太频繁，请稍后再试');
  }
  if (!(await isRegistrationEnabled())) {
    throw new RouteError(HttpStatusCodes.FORBIDDEN, '当前已关闭新用户注册');
  }
  const input = readBody(registerSchema, req.body);
  const exists = await prisma.user.findUnique({ where: { username: input.username } });
  if (exists) {
    throw new RouteError(HttpStatusCodes.CONFLICT, '该用户名已被注册');
  }
  if (input.email) {
    const emailExists = await prisma.user.findUnique({ where: { email: input.email } });
    if (emailExists) {
      throw new RouteError(HttpStatusCodes.CONFLICT, '该邮箱已被使用');
    }
  }
  const created = await prisma.user.create({
    data: {
      username: input.username,
      displayName: input.displayName || input.username,
      email: input.email ?? null,
      passwordHash: hashPassword(input.password),
      roleCode: 'user',
      active: true,
    },
  });
  attempts.delete(ip);
  const token = signUserToken(created);
  const user = presentUser(created);
  res.status(HttpStatusCodes.CREATED).json({
    token,
    ...(await sessionOfRoles([created.roleCode], user)),
  });
});

router.post('/login', async (req, res) => {
  const ip = req.ip ?? 'local';
  if (limited(ip)) {
    throw new RouteError(HttpStatusCodes.TOO_MANY_REQUESTS, '试得太多了，等一会儿再来');
  }
  await ensureAdminBootstrapped();
  const { username, password } = readBody(loginSchema, req.body);
  const normalized = username.toLowerCase();
  const row = await prisma.user.findFirst({
    where: {
      OR: [{ username: normalized }, { email: normalized }],
    },
  });
  if (!row || !verifyPassword(password, row.passwordHash)) {
    throw new RouteError(HttpStatusCodes.UNAUTHORIZED, '用户名或密码不正确');
  }
  if (!row.active) {
    throw new RouteError(HttpStatusCodes.FORBIDDEN, '该账号已被停用，请联系管理员');
  }
  attempts.delete(ip);
  const token = signUserToken(row);
  const user = presentUser(row);
  res.status(HttpStatusCodes.OK).json({
    token,
    ...(await sessionOfRoles([row.roleCode], user)),
  });
});

router.get('/me', async (req, res) => {
  res.status(HttpStatusCodes.OK).json(await sessionOf(req.header('authorization')));
});

router.put('/password', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const { oldPassword, newPassword } = readBody(changePasswordSchema, req.body);
  const row = await prisma.user.findUnique({ where: { id: caller.id } });
  if (!row || !verifyPassword(oldPassword, row.passwordHash)) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '当前密码不正确');
  }
  await prisma.user.update({
    where: { id: caller.id },
    data: { passwordHash: hashPassword(newPassword) },
  });
  res.status(HttpStatusCodes.OK).json({ ok: true });
});

router.put('/profile', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const input = readBody(updateProfileSchema, req.body);
  if (input.email) {
    const taken = await prisma.user.findFirst({
      where: { email: input.email, id: { not: caller.id } },
    });
    if (taken) throw new RouteError(HttpStatusCodes.CONFLICT, '该邮箱已被使用');
  }
  const data: {
    displayName?: string;
    bio?: string;
    email?: string | null;
    avatarConfig?: string;
  } = {};
  if (input.displayName !== undefined) data.displayName = input.displayName;
  if (input.bio !== undefined) data.bio = input.bio;
  if (input.email !== undefined) data.email = input.email;
  if (input.avatarConfig !== undefined) data.avatarConfig = input.avatarConfig;

  const updated = await prisma.user.update({
    where: { id: caller.id },
    data,
  });
  res.status(HttpStatusCodes.OK).json({ user: presentUser(updated) });
});

export default router;
