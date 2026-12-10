import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { originalName, publicUploadUrl, removeStored } from '#src/lib/files.ts';
import { readBody } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';
import { pdfUpload } from '#src/middleware/upload.ts';

const resumeSchema = z.object({
  content: z.string().max(100_000, { error: '正文太长' }),
});

async function getResume() {
  const found = await prisma.resume.findFirst();
  if (found) return found;
  return prisma.resume.create({ data: { content: '', pdfUrl: '', pdfName: '' } });
}

const router = Router();

router.get('/', requirePermission('resume:view', 'resume:write'), async (_req, res) => {
  res.status(HttpStatusCodes.OK).json(await getResume());
});

router.put('/', requireAuth, requirePermission('resume:write'), async (req, res) => {
  const input = readBody(resumeSchema, req.body);
  const current = await getResume();
  const resume = await prisma.resume.update({
    where: { id: current.id },
    data: { content: input.content },
  });
  res.status(HttpStatusCodes.OK).json(resume);
});

router.post('/pdf', requireAuth, requirePermission('resume:write'), pdfUpload.single('file'), async (req, res) => {
  if (!req.file) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '没有收到 PDF');
  }
  const current = await getResume();
  await removeStored(current.pdfUrl);
  const resume = await prisma.resume.update({
    where: { id: current.id },
    data: {
      pdfUrl: publicUploadUrl(req.file.filename),
      pdfName: originalName(req.file.originalname),
    },
  });
  res.status(HttpStatusCodes.OK).json(resume);
});

router.delete('/pdf', requireAuth, requirePermission('resume:write'), async (_req, res) => {
  const current = await getResume();
  await removeStored(current.pdfUrl);
  const resume = await prisma.resume.update({
    where: { id: current.id },
    data: { pdfUrl: '', pdfName: '' },
  });
  res.status(HttpStatusCodes.OK).json(resume);
});

export default router;
