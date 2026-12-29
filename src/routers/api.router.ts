import { Router } from 'express';

import animeRouter from '#src/modules/anime/anime.router.ts';
import arcadeRouter from '#src/modules/arcade/arcade.router.ts';
import authRouter from '#src/modules/auth/auth.router.ts';
import commentsRouter from '#src/modules/comments/comments.router.ts';
import gamesRouter from '#src/modules/games/games.router.ts';
import homeRouter from '#src/modules/home/home.router.ts';
import marqueeRouter from '#src/modules/marquee/marquee.router.ts';
import menusRouter from '#src/modules/menus/menus.router.ts';
import notificationsRouter from '#src/modules/notifications/notifications.router.ts';
import placesRouter from '#src/modules/places/places.router.ts';
import pinyinRouter from '#src/modules/pinyin/pinyin.router.ts';
import postsRouter from '#src/modules/posts/posts.router.ts';
import profileRouter from '#src/modules/profile/profile.router.ts';
import projectsRouter from '#src/modules/projects/projects.router.ts';
import rolesRouter from '#src/modules/roles/roles.router.ts';
import resumeRouter from '#src/modules/resume/resume.router.ts';
import skillsRouter from '#src/modules/skills/skills.router.ts';
import uploadsRouter from '#src/modules/uploads/uploads.router.ts';
import usersRouter from '#src/modules/users/users.router.ts';

const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/home', homeRouter);
apiRouter.use('/marquee', marqueeRouter);
apiRouter.use('/menus', menusRouter);
apiRouter.use('/profile', profileRouter);
apiRouter.use('/skills', skillsRouter);
apiRouter.use('/places', placesRouter);
apiRouter.use('/posts', postsRouter);
apiRouter.use('/comments', commentsRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/projects', projectsRouter);
apiRouter.use('/games', gamesRouter);
apiRouter.use('/anime', animeRouter);
apiRouter.use('/resume', resumeRouter);
apiRouter.use('/roles', rolesRouter);
apiRouter.use('/uploads', uploadsRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/pinyin', pinyinRouter);
apiRouter.use('/arcade', arcadeRouter);

export default apiRouter;
