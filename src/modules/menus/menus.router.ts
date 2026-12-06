import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { sortOrder } from '#src/lib/schemas.ts';
import { readAdminToken } from '#src/lib/token.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const icons = [
  'home',
  'article',
  'work',
  'game',
  'movie',
  'resume',
  'manage',
  'person',
  'code',
  'link',
] as const;

const menuSchema = z.object({
  label: z.string().trim().min(1, { error: '写一个菜单名' }).max(40),
  path: z
    .string()
    .trim()
    .min(1, { error: '写一个路径' })
    .max(300)
    .refine((value) => value.startsWith('/') || /^https?:\/\/\S+$/.test(value), {
      error: '路径要以 / 开头，或写成 http 链接',
    }),
  icon: z.enum(icons, { error: '选一个图标' }),
  sortOrder,
  visible: z.boolean({ error: '是否显示需要是布尔值' }),
});

const router = Router();

router.get('/', async (req, res) => {
  const all = req.query.all === '1' && readAdminToken(req.header('authorization'));
  const items = await prisma.menu.findMany({
    where: all ? undefined : { visible: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  res.status(HttpStatusCodes.OK).json({ items });
});

router.post('/', requireAuth, async (req, res) => {
  const input = readBody(menuSchema, req.body);
  const item = await prisma.menu.create({ data: input });
  res.status(HttpStatusCodes.CREATED).json(item);
});

router.put('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(menuSchema, req.body);
  const existing = await prisma.menu.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项菜单');
  const item = await prisma.menu.update({ where: { id }, data: input });
  res.status(HttpStatusCodes.OK).json(item);
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.menu.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项菜单');
  await prisma.menu.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
