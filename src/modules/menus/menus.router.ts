import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { assertPermission, hasPermission, resolveCaller } from '#src/lib/access.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { sortOrder } from '#src/lib/schemas.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

const idSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
  error: '编号不正确',
});

const permissionCode = z
  .string()
  .trim()
  .max(80)
  .regex(/^$|^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/, { error: '权限码格式为 resource:action' });

const menuSchema = z
  .object({
    label: z.string().trim().min(1, { error: '写一个名称' }).max(40),
    path: z
      .string()
      .trim()
      .max(300)
      .refine((value) => value === '' || value.startsWith('/') || /^https?:\/\/\S+$/.test(value), {
        error: '路径要以 / 开头，或写成 http 链接',
      }),
    icon: z
      .string()
      .trim()
      .min(1, { error: '选一个图标' })
      .max(80)
      .regex(/^[a-z0-9_]+$/, { error: '选一个图标' }),
    kind: z.enum(['directory', 'menu', 'button'], { error: '选择目录、菜单或按钮' }),
    permissionCode,
    parentId: idSchema.nullable(),
    sortOrder,
    visible: z.boolean({ error: '是否显示需要是布尔值' }),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'menu' && value.path.length === 0) {
      ctx.addIssue({ code: 'custom', message: '菜单要写路径', path: ['path'] });
    }
    if (value.kind === 'button' && value.permissionCode.length === 0) {
      ctx.addIssue({ code: 'custom', message: '按钮要写权限码', path: ['permissionCode'] });
    }
  });

function present(item: {
  id: string;
  label: string;
  path: string;
  icon: string;
  kind: string;
  permissionCode: string;
  parentId: string | null;
  sortOrder: number;
  visible: boolean;
}) {
  return {
    id: item.id,
    label: item.label,
    path: item.path,
    icon: item.icon,
    kind: item.kind,
    permissionCode: item.permissionCode,
    parentId: item.parentId,
    sortOrder: item.sortOrder,
    visible: item.visible,
  };
}

async function assertParent(id: string | null, parentId: string | null, kind: string) {
  if (parentId == null) {
    if (kind === 'button') throw new RouteError(HttpStatusCodes.BAD_REQUEST, '按钮要放到菜单下面');
    return;
  }
  if (parentId === id) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '不能把自己设成上级');
  let cursor: string | null = parentId;
  const seen = new Set<string>();
  let depth = 0;
  while (cursor != null) {
    if (cursor === id) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '不能选自己下面的菜单当上级');
    if (seen.has(cursor)) break;
    seen.add(cursor);
    const parent: { kind: string; parentId: string | null } | null = await prisma.menu.findUnique({
      where: { id: cursor },
      select: { kind: true, parentId: true },
    });
    if (!parent) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '没有这个上级菜单');
    if (depth === 0) {
      if (kind === 'button') {
        if (parent.kind !== 'menu' && parent.kind !== 'directory') {
          throw new RouteError(HttpStatusCodes.BAD_REQUEST, '按钮要放到菜单下面');
        }
      } else if (parent.kind !== 'directory') {
        throw new RouteError(HttpStatusCodes.BAD_REQUEST, '只能放到目录里');
      }
    }
    depth += 1;
    cursor = parent.parentId;
  }
}

async function bindToAdmin(menuId: string) {
  const admin = await prisma.role.findUnique({ where: { code: 'admin' } });
  if (!admin) return;
  await prisma.menuRole.create({ data: { menuId, roleId: admin.id } });
}

const menuFields = {
  id: true,
  label: true,
  path: true,
  icon: true,
  kind: true,
  permissionCode: true,
  parentId: true,
  sortOrder: true,
  visible: true,
} as const;

const router = Router();

router.get('/', async (req, res) => {
  const header = req.header('authorization');
  const wantAll = req.query.all === '1';
  const all = wantAll && (await hasPermission(header, 'menus:view', 'menus:write', 'roles:view', 'roles:write'));
  if (wantAll && !all) await assertPermission(header, 'menus:view', 'menus:write', 'roles:view', 'roles:write');
  const { roles } = await resolveCaller(header);
  const items = await prisma.menu.findMany({
    where: all
      ? {}
      : {
          visible: true,
          kind: { not: 'button' },
          roles: { some: { role: { code: { in: roles } } } },
        },
    select: menuFields,
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  res.status(HttpStatusCodes.OK).json({ items: items.map(present) });
});

router.post('/', requireAuth, requirePermission('menus:write'), async (req, res) => {
  const input = readBody(menuSchema, req.body);
  if (input.kind === 'button') input.path = '';
  await assertParent(null, input.parentId, input.kind);
  const item = await prisma.menu.create({ data: input, select: menuFields });
  await bindToAdmin(item.id);
  res.status(HttpStatusCodes.CREATED).json(present(item));
});

router.put('/:id', requireAuth, requirePermission('menus:write'), async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(menuSchema, req.body);
  if (input.kind === 'button') input.path = '';
  const existing = await prisma.menu.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项菜单');
  if (input.kind !== 'directory') {
    const children = await prisma.menu.count({ where: { parentId: id } });
    if (children > 0) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '下面还有内容，先移走再改类型');
  }
  await assertParent(id, input.parentId, input.kind);
  const item = await prisma.menu.update({ where: { id }, data: input, select: menuFields });
  res.status(HttpStatusCodes.OK).json(present(item));
});

router.delete('/:id', requireAuth, requirePermission('menus:write'), async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.menu.findUnique({ where: { id } });
  if (!existing) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这项菜单');
  const children = await prisma.menu.count({ where: { parentId: id } });
  if (children > 0) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '先删掉下面的菜单');
  await prisma.menu.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
