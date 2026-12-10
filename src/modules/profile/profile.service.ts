import { prisma } from '#src/lib/prisma.ts';

export async function getProfile() {
  const found = await prisma.profile.findFirst();
  if (found) return found;
  return prisma.profile.create({
    data: {
      name: 'Anton',
      title: '',
      bio: '',
      location: '',
      email: '',
      github: '',
      avatarUrl: '',
      logoUrl: '',
    },
  });
}
