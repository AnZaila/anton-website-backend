import { PrismaClient } from '@prisma/client';

import {
  defaultManageMenus,
  defaultMenus,
  defaultPost,
  defaultProfile,
  defaultProject,
  defaultResume,
  defaultRoles,
  defaultSkills,
} from '../src/content/defaults.ts';

const prisma = new PrismaClient();

const existing = await prisma.profile.count();
if (existing === 0) {
  await prisma.profile.create({ data: defaultProfile });
  await prisma.skill.createMany({ data: defaultSkills });
  await prisma.post.create({ data: defaultPost });
  await prisma.project.create({ data: defaultProject });
  await prisma.resume.create({ data: defaultResume });
}

for (const role of defaultRoles) {
  await prisma.role.upsert({
    where: { code: role.code },
    update: {},
    create: role,
  });
}

if ((await prisma.menu.count()) === 0) {
  await prisma.menu.createMany({ data: defaultMenus });
}

const manageDir = await prisma.menu.findFirst({ where: { path: '/manage', kind: 'directory' } });
if (manageDir && (await prisma.menu.count({ where: { parentId: manageDir.id } })) === 0) {
  await prisma.menu.createMany({
    data: defaultManageMenus.map((item) => ({ ...item, parentId: manageDir.id })),
  });
}

const been = defaultMenus.find((item) => item.path === '/places');
if (been && !(await prisma.menu.findFirst({ where: { path: been.path } }))) {
  await prisma.menu.create({ data: been });
  const manage = await prisma.menu.findFirst({ where: { path: '/manage', kind: 'directory' } });
  if (manage && manage.sortOrder === 7) {
    await prisma.menu.update({ where: { id: manage.id }, data: { sortOrder: 8 } });
  }
}

const managePlaces = defaultManageMenus.find((item) => item.path === '/manage/places');
const placesParent = await prisma.menu.findFirst({ where: { path: '/manage', kind: 'directory' } });
if (
  managePlaces &&
  placesParent &&
  !(await prisma.menu.findFirst({ where: { path: managePlaces.path } }))
) {
  await prisma.menu.create({ data: { ...managePlaces, parentId: placesParent.id } });
}

const manageMarquee = defaultManageMenus.find((item) => item.path === '/manage/marquee');
const marqueeParent = await prisma.menu.findFirst({ where: { path: '/manage', kind: 'directory' } });
if (
  manageMarquee &&
  marqueeParent &&
  !(await prisma.menu.findFirst({ where: { path: manageMarquee.path } }))
) {
  await prisma.menu.create({ data: { ...manageMarquee, parentId: marqueeParent.id } });
}

const roles = await prisma.role.findMany();
const menus = await prisma.menu.findMany({ include: { roles: true } });
for (const menu of menus) {
  if (menu.roles.length > 0) continue;
  await prisma.menuRole.createMany({
    data: roles.map((role) => ({ menuId: menu.id, roleId: role.id })),
  });
}

await prisma.$disconnect();
