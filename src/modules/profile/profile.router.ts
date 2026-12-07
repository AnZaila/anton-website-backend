import { Router } from 'express';
import { z } from 'zod';

import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { httpUrl, mediaUrl } from '#src/lib/schemas.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

import { getProfile } from './profile.service.ts';

const profileSchema = z.object({
  name: z.string().trim().min(1, { error: '写一个名字' }).max(80),
  title: z.string().trim().min(1, { error: '写一句介绍' }).max(160),
  bio: z.string().trim().max(8000),
  location: z.string().trim().max(80),
  email: z
    .string()
    .trim()
    .max(160)
    .refine(
      (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      {
        error: '邮箱格式不对',
      },
    ),
  github: httpUrl,
  avatarUrl: mediaUrl,
});

const router = Router();

router.get('/', async (_req, res) => {
  res.status(HttpStatusCodes.OK).json(await getProfile());
});

router.put('/', requireAuth, async (req, res) => {
  const input = readBody(profileSchema, req.body);
  const current = await getProfile();
  if (current.avatarUrl !== input.avatarUrl) {
    await removeStored(current.avatarUrl);
  }
  const profile = await prisma.profile.update({
    where: { id: current.id },
    data: input,
  });
  res.status(HttpStatusCodes.OK).json(profile);
});

export default router;
