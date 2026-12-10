import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const guestPaths = new Set(['/', '/posts', '/projects', '/games', '/anime', '/resume', '/places']);

const permissionByPath: Record<string, string> = {
  '/': 'home:view',
  '/posts': 'posts:view',
  '/projects': 'projects:view',
  '/games': 'games:view',
  '/anime': 'anime:view',
  '/resume': 'resume:view',
  '/places': 'places:view',
  '/manage/roles': 'roles:view',
  '/manage/menus': 'menus:view',
  '/manage/profile': 'profile:view',
  '/manage/skills': 'skills:view',
  '/manage/posts': 'posts:view',
  '/manage/projects': 'projects:view',
  '/manage/games': 'games:view',
  '/manage/anime': 'anime:view',
  '/manage/resume': 'resume:view',
  '/manage/places': 'places:view',
  '/manage/marquee': 'marquee:view',
};

for (const role of [
  { code: 'guest', name: '访客' },
  { code: 'admin', name: '管理员' },
]) {
  await prisma.role.upsert({
    where: { code: role.code },
    update: {},
    create: role,
  });
}

if ((await prisma.menu.count()) === 0) {
  await prisma.menu.createMany({
    data: [
      { label: '主页', path: '/', icon: 'home', kind: 'menu', permissionCode: 'home:view', sortOrder: 1, visible: true },
      { label: '帖子', path: '/posts', icon: 'article', kind: 'menu', permissionCode: 'posts:view', sortOrder: 2, visible: true },
      { label: '项目', path: '/projects', icon: 'work', kind: 'menu', permissionCode: 'projects:view', sortOrder: 3, visible: true },
      { label: '游戏', path: '/games', icon: 'sports_esports', kind: 'menu', permissionCode: 'games:view', sortOrder: 4, visible: true },
      { label: '番剧', path: '/anime', icon: 'movie', kind: 'menu', permissionCode: 'anime:view', sortOrder: 5, visible: true },
      { label: '简历', path: '/resume', icon: 'description', kind: 'menu', permissionCode: 'resume:view', sortOrder: 6, visible: true },
      { label: '去过', path: '/places', icon: 'place', kind: 'menu', permissionCode: 'places:view', sortOrder: 7, visible: true },
      { label: '管理', path: '/manage', icon: 'admin_panel_settings', kind: 'directory', permissionCode: '', sortOrder: 8, visible: true },
    ],
  });
}

const manageDir = await prisma.menu.findFirst({ where: { path: '/manage', kind: 'directory' } });
if (manageDir && (await prisma.menu.count({ where: { parentId: manageDir.id } })) === 0) {
  await prisma.menu.createMany({
    data: [
      { label: '角色', path: '/manage/roles', icon: 'badge', kind: 'menu', permissionCode: 'roles:view', sortOrder: 0, visible: true, parentId: manageDir.id },
      { label: '菜单', path: '/manage/menus', icon: 'menu', kind: 'menu', permissionCode: 'menus:view', sortOrder: 1, visible: true, parentId: manageDir.id },
      { label: '资料', path: '/manage/profile', icon: 'person', kind: 'menu', permissionCode: 'profile:view', sortOrder: 2, visible: true, parentId: manageDir.id },
      { label: '技能', path: '/manage/skills', icon: 'code', kind: 'menu', permissionCode: 'skills:view', sortOrder: 3, visible: true, parentId: manageDir.id },
      { label: '帖子', path: '/manage/posts', icon: 'article', kind: 'menu', permissionCode: 'posts:view', sortOrder: 4, visible: true, parentId: manageDir.id },
      { label: '项目', path: '/manage/projects', icon: 'work', kind: 'menu', permissionCode: 'projects:view', sortOrder: 5, visible: true, parentId: manageDir.id },
      { label: '游戏', path: '/manage/games', icon: 'sports_esports', kind: 'menu', permissionCode: 'games:view', sortOrder: 6, visible: true, parentId: manageDir.id },
      { label: '番剧', path: '/manage/anime', icon: 'movie', kind: 'menu', permissionCode: 'anime:view', sortOrder: 7, visible: true, parentId: manageDir.id },
      { label: '简历', path: '/manage/resume', icon: 'description', kind: 'menu', permissionCode: 'resume:view', sortOrder: 8, visible: true, parentId: manageDir.id },
      { label: '去过', path: '/manage/places', icon: 'place', kind: 'menu', permissionCode: 'places:view', sortOrder: 10, visible: true, parentId: manageDir.id },
      { label: '跑马灯', path: '/manage/marquee', icon: 'view_carousel', kind: 'menu', permissionCode: 'marquee:view', sortOrder: 11, visible: true, parentId: manageDir.id },
    ],
  });
}

const roles = await prisma.role.findMany();
const menus = await prisma.menu.findMany({ include: { roles: true } });
for (const menu of menus) {
  const permissionCode = menu.permissionCode || permissionByPath[menu.path] || '';
  if (permissionCode && permissionCode !== menu.permissionCode) {
    await prisma.menu.update({ where: { id: menu.id }, data: { permissionCode } });
  }
}

const manageMenus = await prisma.menu.findMany({
  where: { kind: 'menu', path: { startsWith: '/manage/' } },
  include: { children: true, roles: true },
});
for (const parent of manageMenus) {
  const writeCode = parent.permissionCode.replace(':view', ':write');
  if (!writeCode.endsWith(':write')) continue;
  if (parent.children.some((child) => child.kind === 'button' && child.permissionCode === writeCode)) continue;
  await prisma.menu.create({
    data: {
      label: '编辑',
      path: '',
      icon: 'edit',
      kind: 'button',
      permissionCode: writeCode,
      sortOrder: 100,
      visible: false,
      parentId: parent.id,
      roles: {
        create: parent.roles.length
          ? parent.roles.map((link) => ({ roleId: link.roleId }))
          : roles.filter((role) => role.code === 'admin').map((role) => ({ roleId: role.id })),
      },
    },
  });
}

const linked = await prisma.menu.findMany({ include: { roles: true } });
for (const menu of linked) {
  if (menu.roles.length > 0) continue;
  const links = roles.filter((role) => {
    if (role.code === 'admin') return true;
    return role.code === 'guest' && guestPaths.has(menu.path);
  });
  if (links.length === 0) continue;
  await prisma.menuRole.createMany({
    data: links.map((role) => ({ menuId: menu.id, roleId: role.id })),
  });
}

await prisma.$disconnect();
