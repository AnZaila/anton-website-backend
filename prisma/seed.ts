import { PrismaClient } from '@prisma/client';

import { hashPassword } from '../src/lib/password.ts';

const prisma = new PrismaClient();

const publicPaths = new Set([
  '/',
  '/posts',
  '/projects',
  '/games',
  '/anime',
  '/resume',
  '/places',
  '/pinyin',
  '/pinyin/chart',
  '/pinyin/listen',
  '/pinyin/typing',
  '/pinyin/mistakes',
]);

const permissionByPath: Record<string, string> = {
  '/': 'home:view',
  '/posts': 'posts:view',
  '/projects': 'projects:view',
  '/games': 'games:view',
  '/anime': 'anime:view',
  '/resume': 'resume:view',
  '/places': 'places:view',
  '/pinyin': 'pinyin:view',
  '/pinyin/chart': 'pinyin:view',
  '/pinyin/listen': 'pinyin:view',
  '/pinyin/typing': 'pinyin:view',
  '/pinyin/mistakes': 'pinyin:view',
  '/manage/roles': 'roles:view',
  '/manage/menus': 'menus:view',
  '/manage/users': 'users:view',
  '/manage/profile': 'profile:view',
  '/manage/skills': 'skills:view',
  '/manage/posts': 'posts:view',
  '/manage/comments': 'comments:view',
  '/manage/projects': 'projects:view',
  '/manage/games': 'games:view',
  '/manage/anime': 'anime:view',
  '/manage/resume': 'resume:view',
  '/manage/places': 'places:view',
  '/manage/marquee': 'marquee:view',
  '/manage/arcade': 'arcade:view',
};

// 1. 内置角色：访客 / 普通用户 / 管理员
for (const role of [
  { code: 'guest', name: '访客' },
  { code: 'user', name: '普通用户' },
  { code: 'admin', name: '管理员' },
]) {
  await prisma.role.upsert({
    where: { code: role.code },
    update: {},
    create: role,
  });
}

// 2. 初始化站点配置（默认开启注册，管理员可在后台随时开关）
await prisma.siteSetting.upsert({
  where: { key: 'registration_enabled' },
  update: {},
  create: { key: 'registration_enabled', value: 'true' },
});

// 3. 初始化默认管理员账号（使用环境变量 ADMIN_KEY 作为初始密码，便于无痛迁移）
const existingAdmin = await prisma.user.findFirst({ where: { roleCode: 'admin' } });
if (!existingAdmin) {
  const initialPassword = (process.env.ADMIN_KEY ?? '').trim() || 'admin123456';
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

// 4. 首次初始化基础菜单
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
      { label: '管理', path: '/manage', icon: 'admin_panel_settings', kind: 'directory', permissionCode: '', sortOrder: 9, visible: true },
    ],
  });
}

// 5. 幂等补齐「拼音」可管理目录及其 5 个子菜单
let pinyinDir = await prisma.menu.findFirst({ where: { path: '/pinyin', kind: 'directory' } });
if (!pinyinDir) {
  pinyinDir = await prisma.menu.create({
    data: {
      label: '拼音',
      path: '/pinyin',
      icon: 'translate',
      kind: 'directory',
      permissionCode: 'pinyin:view',
      sortOrder: 8,
      visible: true,
    },
  });
}
const existingPinyinChildren = await prisma.menu.findMany({ where: { parentId: pinyinDir.id } });
if (existingPinyinChildren.length === 0) {
  await prisma.menu.createMany({
    data: [
      { label: '学习路径', path: '/pinyin', icon: 'route', kind: 'menu', permissionCode: 'pinyin:view', sortOrder: 1, visible: true, parentId: pinyinDir.id },
      { label: '拼音表与拼读', path: '/pinyin/chart', icon: 'grid_view', kind: 'menu', permissionCode: 'pinyin:view', sortOrder: 2, visible: true, parentId: pinyinDir.id },
      { label: '听音写拼音', path: '/pinyin/listen', icon: 'hearing', kind: 'menu', permissionCode: 'pinyin:view', sortOrder: 3, visible: true, parentId: pinyinDir.id },
      { label: '拼音打字', path: '/pinyin/typing', icon: 'keyboard', kind: 'menu', permissionCode: 'pinyin:view', sortOrder: 4, visible: true, parentId: pinyinDir.id },
      { label: '错题复习', path: '/pinyin/mistakes', icon: 'psychology', kind: 'menu', permissionCode: 'pinyin:view', sortOrder: 5, visible: true, parentId: pinyinDir.id },
    ],
  });
}

// 6. 幂等补齐「管理」子菜单（含新增的「用户与注册」）
const manageDir = await prisma.menu.findFirst({ where: { path: '/manage', kind: 'directory' } });
if (manageDir) {
  if ((await prisma.menu.count({ where: { parentId: manageDir.id } })) === 0) {
    await prisma.menu.createMany({
      data: [
        { label: '角色', path: '/manage/roles', icon: 'badge', kind: 'menu', permissionCode: 'roles:view', sortOrder: 0, visible: true, parentId: manageDir.id },
        { label: '菜单', path: '/manage/menus', icon: 'menu', kind: 'menu', permissionCode: 'menus:view', sortOrder: 1, visible: true, parentId: manageDir.id },
        { label: '用户与注册', path: '/manage/users', icon: 'manage_accounts', kind: 'menu', permissionCode: 'users:view', sortOrder: 2, visible: true, parentId: manageDir.id },
        { label: '资料', path: '/manage/profile', icon: 'person', kind: 'menu', permissionCode: 'profile:view', sortOrder: 3, visible: true, parentId: manageDir.id },
        { label: '技能', path: '/manage/skills', icon: 'code', kind: 'menu', permissionCode: 'skills:view', sortOrder: 4, visible: true, parentId: manageDir.id },
        { label: '帖子', path: '/manage/posts', icon: 'article', kind: 'menu', permissionCode: 'posts:view', sortOrder: 5, visible: true, parentId: manageDir.id },
        { label: '评论', path: '/manage/comments', icon: 'forum', kind: 'menu', permissionCode: 'comments:view', sortOrder: 6, visible: true, parentId: manageDir.id },
        { label: '项目', path: '/manage/projects', icon: 'work', kind: 'menu', permissionCode: 'projects:view', sortOrder: 7, visible: true, parentId: manageDir.id },
        { label: '游戏', path: '/manage/games', icon: 'sports_esports', kind: 'menu', permissionCode: 'games:view', sortOrder: 7, visible: true, parentId: manageDir.id },
        { label: '番剧', path: '/manage/anime', icon: 'movie', kind: 'menu', permissionCode: 'anime:view', sortOrder: 8, visible: true, parentId: manageDir.id },
        { label: '简历', path: '/manage/resume', icon: 'description', kind: 'menu', permissionCode: 'resume:view', sortOrder: 9, visible: true, parentId: manageDir.id },
        { label: '去过', path: '/manage/places', icon: 'place', kind: 'menu', permissionCode: 'places:view', sortOrder: 10, visible: true, parentId: manageDir.id },
        { label: '跑马灯', path: '/manage/marquee', icon: 'view_carousel', kind: 'menu', permissionCode: 'marquee:view', sortOrder: 11, visible: true, parentId: manageDir.id },
        { label: '游乐场记录', path: '/manage/arcade', icon: 'history', kind: 'menu', permissionCode: 'arcade:view', sortOrder: 12, visible: true, parentId: manageDir.id },
      ],
    });
  } else {
    const usersMenu = await prisma.menu.findFirst({ where: { path: '/manage/users' } });
    if (!usersMenu) {
      await prisma.menu.create({
        data: {
          label: '用户与注册',
          path: '/manage/users',
          icon: 'manage_accounts',
          kind: 'menu',
          permissionCode: 'users:view',
          sortOrder: 2,
          visible: true,
          parentId: manageDir.id,
        },
      });
    }
    const commentsMenu = await prisma.menu.findFirst({ where: { path: '/manage/comments' } });
    if (!commentsMenu) {
      await prisma.menu.create({
        data: {
          label: '评论',
          path: '/manage/comments',
          icon: 'forum',
          kind: 'menu',
          permissionCode: 'comments:view',
          sortOrder: 6,
          visible: true,
          parentId: manageDir.id,
        },
      });
    }
    const arcadeManageMenu = await prisma.menu.findFirst({ where: { path: '/manage/arcade' } });
    if (!arcadeManageMenu) {
      await prisma.menu.create({
        data: {
          label: '游乐场记录',
          path: '/manage/arcade',
          icon: 'history',
          kind: 'menu',
          permissionCode: 'arcade:view',
          sortOrder: 12,
          visible: true,
          parentId: manageDir.id,
        },
      });
    }
  }
}

const roles = await prisma.role.findMany();
const menus = await prisma.menu.findMany({ include: { roles: true } });
for (const menu of menus) {
  const permissionCode = menu.permissionCode || permissionByPath[menu.path] || '';
  if (permissionCode && permissionCode !== menu.permissionCode) {
    await prisma.menu.update({ where: { id: menu.id }, data: { permissionCode } });
  }
}

// 7. 为每个 /manage/* 菜单自动补齐「编辑」按钮权限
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

// 8. 补齐角色与菜单绑定（admin 全量；guest & user 绑定公开菜单与拼音菜单）
const linked = await prisma.menu.findMany({ include: { roles: true } });
const adminRole = roles.find((r) => r.code === 'admin');
const guestRole = roles.find((r) => r.code === 'guest');
const userRole = roles.find((r) => r.code === 'user');

for (const menu of linked) {
  const existingRoleIds = new Set(menu.roles.map((r) => r.roleId));
  const toAdd: { menuId: string; roleId: string }[] = [];
  if (adminRole && !existingRoleIds.has(adminRole.id)) {
    toAdd.push({ menuId: menu.id, roleId: adminRole.id });
  }
  if (publicPaths.has(menu.path)) {
    if (guestRole && menu.roles.length === 0 && !existingRoleIds.has(guestRole.id)) {
      toAdd.push({ menuId: menu.id, roleId: guestRole.id });
    }
    if (userRole && !existingRoleIds.has(userRole.id)) {
      toAdd.push({ menuId: menu.id, roleId: userRole.id });
    }
  }
  if (toAdd.length > 0) {
    await prisma.menuRole.createMany({ data: toAdd, skipDuplicates: true });
  }
}

await prisma.$disconnect();
