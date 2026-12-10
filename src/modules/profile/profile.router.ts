import { Router } from 'express';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { uploadDir, removeStored } from '#src/lib/files.ts';
import { pngToIco } from '#src/lib/ico.ts';
import { readBody } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { httpUrl, mediaUrl } from '#src/lib/schemas.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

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
  logoUrl: mediaUrl,
});

const router = Router();

router.get('/favicon.ico', async (_req, res) => {
  const profile = await getProfile();
  if (!profile.logoUrl.startsWith('/uploads/')) {
    res.status(HttpStatusCodes.NOT_FOUND).end();
    return;
  }
  try {
    const png = await readFile(path.join(uploadDir, path.basename(profile.logoUrl)));
    res.setHeader('Content-Type', 'image/x-icon');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(pngToIco(png));
  } catch {
    res.status(HttpStatusCodes.NOT_FOUND).end();
  }
});

router.get('/', async (_req, res) => {
  res.status(HttpStatusCodes.OK).json(await getProfile());
});

router.put('/', requireAuth, requirePermission('profile:write'), async (req, res) => {
  const input = readBody(profileSchema, req.body);
  const current = await getProfile();
  if (current.avatarUrl !== input.avatarUrl) {
    await removeStored(current.avatarUrl);
  }
  if (current.logoUrl !== input.logoUrl) {
    await removeStored(current.logoUrl);
  }
  const profile = await prisma.profile.update({
    where: { id: current.id },
    data: input,
  });
  res.status(HttpStatusCodes.OK).json(profile);
});

export default router;
