import { PrismaClient } from '@prisma/client';

import {
  defaultMenus,
  defaultPost,
  defaultProfile,
  defaultProject,
  defaultResume,
  defaultSkills,
} from '../src/content/defaults.ts';

const prisma = new PrismaClient();

const existing = await prisma.profile.count();
if (existing === 0) {
  await prisma.profile.create({ data: { id: 1, ...defaultProfile } });
  await prisma.skill.createMany({ data: defaultSkills });
  await prisma.post.create({ data: defaultPost });
  await prisma.project.create({ data: defaultProject });
  await prisma.resume.create({ data: { id: 1, ...defaultResume } });
}

if ((await prisma.menu.count()) === 0) {
  await prisma.menu.createMany({ data: defaultMenus });
}

await prisma.$disconnect();
