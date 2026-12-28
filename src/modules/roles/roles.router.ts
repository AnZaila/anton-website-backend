import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

const idSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
  error: '编号不正确',
});

const menusSchema = z.object({
  menuIds: z.array(idSchema).max(200),
});

function builtin(code: string) {
  return code === 'guest' || code === 'user' || code === 'admin';
}

function present(role: {
  id: string;
  code: string;
  name: string;
  menus: { menuId: string; menu: { permissionCode: string } }[];
}) {
  return {
    id: role.id,
    code: role.code,
    name: role.name,
    builtin: builtin(role.code),
    menuIds: role.menus.map((link) => link.menuId),
    permissions: [
      ...new Set(role.menus.map((link) => link.menu.permissionCode).filter((code) => code.length > 0)),
    ],
  };
}

function expandWithParents(items: { id: string; parentId: string | null }[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const expanded = new Set<string>();
  for (const id of ids) {
    let cursor: string | null = id;
    while (cursor && !expanded.has(cursor)) {
      expanded.add(cursor);
      cursor = byId.get(cursor)?.parentId ?? null;
    }
  }
  return [...expanded];
}

const roleInclude = {
  menus: { select: { menuId: true, menu: { select: { permissionCode: true } } } },
} as const;

const router = Router();

router.get('/', requireAuth, requirePermission('roles:view', 'roles:write'), async (_req, res) => {
  const items = await prisma.role.findMany({
    include: roleInclude,
    orderBy: { id: 'asc' },
  });
  res.status(HttpStatusCodes.OK).json({ items: items.map(present) });
});

router.put('/:id/menus', requireAuth, requirePermission('roles:write'), async (req, res) => {
  const id = readId(req.params.id);
  const { menuIds } = readBody(menusSchema, req.body);
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个角色');
  const unique = [...new Set(menuIds)];
  const found = await prisma.menu.findMany({
    where: { id: { in: unique } },
    select: { id: true, parentId: true },
  });
  if (found.length !== unique.length) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '有不存在的菜单');
  }
  const all = await prisma.menu.findMany({ select: { id: true, parentId: true } });
  const links = expandWithParents(all, unique).map((menuId) => ({ menuId }));
  const [, item] = await prisma.$transaction([
    prisma.menuRole.deleteMany({ where: { roleId: id } }),
    prisma.role.update({
      where: { id },
      data: { menus: { create: links } },
      include: roleInclude,
    }),
  ]);
  res.status(HttpStatusCodes.OK).json(present(item));
});

export default router;
