import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { removeStored } from '#src/lib/files.ts';
import { readBody, readId, readPage, readQueryText } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { httpUrl, mediaUrl, sortOrder } from '#src/lib/schemas.ts';
import { joinTags, splitTags } from '#src/lib/tags.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

const projectSchema = z.object({
  name: z.string().trim().min(1, { error: '写一个项目名' }).max(120),
  summary: z.string().trim().min(1, { error: '写一句简介' }).max(400),
  description: z.string().trim().max(8000),
  url: httpUrl,
  repoUrl: httpUrl,
  tags: z.array(z.string().trim().min(1).max(24)).max(12),
  coverUrl: mediaUrl,
  featured: z.boolean({ error: '需要说明是否放在主页' }),
  sortOrder,
});

type ProjectRow = {
  tags: string;
  id: string;
  name: string;
  summary: string;
  description: string;
  url: string;
  repoUrl: string;
  coverUrl: string;
  featured: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export function toProject(row: ProjectRow) {
  return { ...row, tags: splitTags(row.tags) };
}

const order = [
  { featured: 'desc' as const },
  { sortOrder: 'asc' as const },
  { id: 'desc' as const },
];

const router = Router();

router.get('/', requirePermission('projects:view', 'projects:write'), async (req, res) => {
  const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
  const tag = typeof req.query.tag === 'string' ? req.query.tag.trim() : '';
  const q = readQueryText(req.query.q);
  const filters = [
    ...(tag
      ? [
          {
            OR: [
              { tags: tag },
              { tags: { startsWith: `${tag}, ` } },
              { tags: { endsWith: `, ${tag}` } },
              { tags: { contains: `, ${tag}, ` } },
            ],
          },
        ]
      : []),
    ...(q
      ? [
          {
            OR: [
              { name: { contains: q } },
              { summary: { contains: q } },
              { tags: { contains: q } },
            ],
          },
        ]
      : []),
  ];
  const where = filters.length > 0 ? { AND: filters } : {};
  const [rows, total, tagRows] = await Promise.all([
    prisma.project.findMany({ where, orderBy: order, skip, take: pageSize }),
    prisma.project.count({ where }),
    prisma.project.findMany({ select: { tags: true } }),
  ]);
  const tags = [...new Set(tagRows.flatMap((row) => splitTags(row.tags)))];
  res.status(HttpStatusCodes.OK).json({
    items: rows.map(toProject),
    total,
    page,
    pageSize,
    tags,
  });
});

router.get('/:id', requirePermission('projects:view', 'projects:write'), async (req, res) => {
  const id = readId(req.params.id);
  const row = await prisma.project.findUnique({ where: { id } });
  if (!row) throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个项目');
  res.status(HttpStatusCodes.OK).json(toProject(row));
});

router.post('/', requireAuth, requirePermission('projects:write'), async (req, res) => {
  const input = readBody(projectSchema, req.body);
  const row = await prisma.project.create({
    data: { ...input, tags: joinTags(input.tags) },
  });
  res.status(HttpStatusCodes.CREATED).json(toProject(row));
});

router.put('/:id', requireAuth, requirePermission('projects:write'), async (req, res) => {
  const id = readId(req.params.id);
  const input = readBody(projectSchema, req.body);
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个项目');
  if (existing.coverUrl !== input.coverUrl)
    await removeStored(existing.coverUrl);
  const row = await prisma.project.update({
    where: { id },
    data: { ...input, tags: joinTags(input.tags) },
  });
  res.status(HttpStatusCodes.OK).json(toProject(row));
});

router.delete('/:id', requireAuth, requirePermission('projects:write'), async (req, res) => {
  const id = readId(req.params.id);
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing)
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '没有这个项目');
  await removeStored(existing.coverUrl);
  await prisma.project.delete({ where: { id } });
  res.status(HttpStatusCodes.NO_CONTENT).end();
});

export default router;
