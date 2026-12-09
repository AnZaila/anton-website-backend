import { Router } from 'express';

import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { prisma } from '#src/lib/prisma.ts';
import { splitTags } from '#src/lib/tags.ts';
import { presentAnime } from '#src/modules/anime/anime.router.ts';
import { presentGame } from '#src/modules/games/games.router.ts';
import { getProfile } from '#src/modules/profile/profile.service.ts';

const router = Router();

function parseImages(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

router.get('/', async (_req, res) => {
  const [profile, skills, projects, posts, playing, watching, place, marquees] =
    await Promise.all([
      getProfile(),
      prisma.skill.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }),
      prisma.project.findMany({
        orderBy: [{ featured: 'desc' }, { sortOrder: 'asc' }, { id: 'desc' }],
        take: 4,
      }),
      prisma.post.findMany({
        where: { published: true },
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: 4,
        select: {
          id: true,
          title: true,
          slug: true,
          summary: true,
          coverUrl: true,
          published: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.game.findFirst({
        where: { status: 'playing' },
        orderBy: [{ sortOrder: 'asc' }, { id: 'desc' }],
      }),
      prisma.anime.findFirst({
        where: { status: 'watching' },
        orderBy: [{ sortOrder: 'asc' }, { id: 'desc' }],
      }),
      prisma.place.findFirst({
        orderBy: [{ visitedAt: 'desc' }, { sortOrder: 'asc' }, { id: 'desc' }],
      }),
      prisma.marquee.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }),
    ]);

  res.status(HttpStatusCodes.OK).json({
    profile,
    skills,
    projects: projects.map((project) => ({
      ...project,
      tags: splitTags(project.tags),
    })),
    posts,
    playing: playing ? presentGame(playing) : null,
    watching: watching ? presentAnime(watching) : null,
    place: place ? { ...place, images: parseImages(place.images) } : null,
    marquees,
  });
});

export default router;
