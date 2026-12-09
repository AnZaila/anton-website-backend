import { Router } from 'express';

import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { prisma } from '#src/lib/prisma.ts';
import { plainScore } from '#src/lib/schemas.ts';
import { splitTags } from '#src/lib/tags.ts';
import { presentGame } from '#src/modules/games/games.router.ts';
import { getProfile } from '#src/modules/profile/profile.service.ts';

const router = Router();

router.get('/', async (_req, res) => {
  const [profile, skills, projects, posts, playing, watching] =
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
    watching: watching ? { ...watching, rating: plainScore(watching.rating) } : null,
  });
});

export default router;
