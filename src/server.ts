import { Prisma } from '@prisma/client';
import cors from 'cors';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import helmet from 'helmet';
import logger from 'jet-logger';
import morgan from 'morgan';
import multer from 'multer';

import { RouteError } from '#src/common/classes/route-errors.ts';
import { Env, NodeEnvs } from '#src/common/constants/env.constants.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { uploadDir } from '#src/lib/files.ts';
import apiRouter from '#src/routers/api.router.ts';

const app = express();

app.use(
  cors({
    origin: Env.CORS_ORIGIN.split(',').map((item) => item.trim()),
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

if (Env.NODE_ENV === NodeEnvs.DEVELOPMENT) {
  app.use(morgan('dev'));
}

if (Env.NODE_ENV === NodeEnvs.PRODUCTION) {
  app.use(helmet());
}

app.use(
  '/uploads',
  express.static(uploadDir, {
    fallthrough: false,
    setHeaders(res) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }),
);

app.use('/api', apiRouter);

app.use('/api', (_req, res) => {
  res.status(HttpStatusCodes.NOT_FOUND).json({ error: '没有这个接口' });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof RouteError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? '文件太大' : '文件没有传上来';
    return res.status(HttpStatusCodes.BAD_REQUEST).json({ error: message });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res
        .status(HttpStatusCodes.CONFLICT)
        .json({ error: '已经有一条相同的内容' });
    }
    if (err.code === 'P2025') {
      return res.status(HttpStatusCodes.NOT_FOUND).json({ error: '没有找到' });
    }
  }
  if ('type' in err && err.type === 'entity.parse.failed') {
    return res
      .status(HttpStatusCodes.BAD_REQUEST)
      .json({ error: '请求格式不正确' });
  }
  if (
    err.message === '只接收 jpg、png、webp、gif' ||
    err.message === '只接收 PDF'
  ) {
    return res
      .status(HttpStatusCodes.UNSUPPORTED_MEDIA_TYPE)
      .json({ error: err.message });
  }
  if (Env.NODE_ENV !== NodeEnvs.TEST) {
    logger.err(err, true);
  }
  return res
    .status(HttpStatusCodes.INTERNAL_SERVER_ERROR)
    .json({ error: '服务器出错了' });
});

export default app;
