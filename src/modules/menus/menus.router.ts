import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { sortOrder } from '#src/lib/schemas.ts';
import { callerRoleCodes, readAdminToken } from '#src/lib/token.ts';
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
  roleIds: z
    .array(z.number().int().positive())
    .min(1, { error: '至少选一个角色' })
    .max(20),
});

const menuInclude = {
  roles: { include: { role: true }, orderBy: { roleId: 'asc' as const } },
} as const;

type MenuRow = {
  id: number;
  label: string;
  path: string;
  icon: string;
  sortOrder: number;
  visible: boolean;
  roles: { role: { id: number; code: string; name: string } }[];
};

function present(item: MenuRow) {
  return {
    id: item.id,
    label: item.label,
    path: item.path,
    icon: item.icon,
    sortOrder: item.sortOrder,
    visible: item.visible,
    roles: item.roles.map((link) => link.role),
  };
}

async function roleLinks(roleIds: number[]) {
  const unique = [...new Set(roleIds)];
  const found = await prisma.role.findMany({ where: { id: { in: unique } } });
  if (found.length !== unique.length) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '有不存在的角色');
  }
  return unique.map((roleId) => ({ roleId }));
}

const router = Router();

router.get('/', async (req, res) => {
  const header = req.header('authorization');
  const all = req.query.all === '1' && readAdminToken(header);
  const items = await prisma.menu.findMany({
    where: all
      ? undefined
      : {
          visible: true,
          roles: { some: { role: { code: { in: callerRoleCodes(header) } } } },
        },
    include: menuInclude,
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  res.status(HttpStatusCodes.OK).json({ items: items.map(present) });
});

router.post('/', requireAuth, async (req, res) => {
  const { roleIds, ...input } = readBody(menuSchema, req.body);
  const item = await prisma.menu.create({
    data: { ...input, roles: { create: await roleLinks(roleIds) } },
    include: menuInclude,
  });
  res.status(HttpStatusCodes.CREATED).json(present(item));
});

router.put('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const { roleIds, ...input } = readBody(menuSchema, req.body);
  const existing = await prisma.menu.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项菜单');
  const links = await roleLinks(roleIds);
  const [, item] = await prisma.$transaction([
    prisma.menuRole.deleteMany({ where: { menuId: id } }),
    prisma.menu.update({
      where: { id },
      data: { ...input, roles: { create: links } },
      include: menuInclude,
    }),
  ]);
  res.status(HttpStatusCodes.OK).json(present(item));
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.menu.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项菜单');
  await prisma.menu.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
