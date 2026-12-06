import { Router } from 'express';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { publicUploadUrl } from '#src/lib/files.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { imageUpload } from '#src/middleware/upload.ts';

const router = Router();

router.post('/', requireAuth, imageUpload.single('file'), (req, res) => {
  if (!req.file) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '没有收到图片');
  }
  res
    .status(HttpStatusCodes.CREATED)
    .json({ url: publicUploadUrl(req.file.filename) });
});

export default router;
