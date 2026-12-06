import { defaultProfile } from '#src/content/defaults.ts';
import { prisma } from '#src/lib/prisma.ts';

export async function getProfile() {
  const found = await prisma.profile.findUnique({ where: { id: 1 } });
  if (found) return found;
  return prisma.profile.create({ data: { id: 1, ...defaultProfile } });
}
