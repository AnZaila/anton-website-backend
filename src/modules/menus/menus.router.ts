import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { readBody, readId } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { sortOrder } from '#src/lib/schemas.ts';
import { callerRoleCodes, readAdminToken } from '#src/lib/token.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const idSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
  error: '编号不正确',
});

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
    kind: z.enum(['directory', 'menu'], { error: '选择目录或菜单' }),
    parentId: idSchema.nullable(),
    sortOrder,
    visible: z.boolean({ error: '是否显示需要是布尔值' }),
    roleIds: z.array(idSchema).min(1, { error: '至少选一个角色' }).max(20),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'menu' && value.path.length === 0) {
      ctx.addIssue({ code: 'custom', message: '菜单要写路径', path: ['path'] });
    }
  });

const menuInclude = {
  roles: { include: { role: true }, orderBy: { roleId: 'asc' as const } },
} as const;

type MenuRow = {
  id: string;
  label: string;
  path: string;
  icon: string;
  kind: string;
  parentId: string | null;
  sortOrder: number;
  visible: boolean;
  roles: { role: { id: string; code: string; name: string } }[];
};

function present(item: MenuRow) {
  return {
    id: item.id,
    label: item.label,
    path: item.path,
    icon: item.icon,
    kind: item.kind,
    parentId: item.parentId,
    sortOrder: item.sortOrder,
    visible: item.visible,
    roles: item.roles.map((link) => link.role),
  };
}

async function assertParent(id: string | null, parentId: string | null) {
  if (parentId == null) return;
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
    if (depth === 0 && parent.kind !== 'directory') {
      throw new RouteError(HttpStatusCodes.BAD_REQUEST, '只能放到目录里');
    }
    depth += 1;
    cursor = parent.parentId;
  }
}

async function roleLinks(roleIds: string[]) {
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
    where: all ? {} : { visible: true, roles: { some: { role: { code: { in: callerRoleCodes(header) } } } } },
    include: menuInclude,
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  res.status(HttpStatusCodes.OK).json({ items: items.map(present) });
});

router.post('/', requireAuth, async (req, res) => {
  const { roleIds, ...input } = readBody(menuSchema, req.body);
  await assertParent(null, input.parentId);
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
  if (input.kind === 'menu') {
    const children = await prisma.menu.count({ where: { parentId: id } });
    if (children > 0) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '下面还有内容，先移走再改成菜单');
  }
  await assertParent(id, input.parentId);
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
  const children = await prisma.menu.count({ where: { parentId: id } });
  if (children > 0) throw new RouteError(HttpStatusCodes.BAD_REQUEST, '先删掉下面的菜单');
  await prisma.menu.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
