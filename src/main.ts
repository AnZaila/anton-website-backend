import http from 'node:http';
import logger from 'jet-logger';

import { Env } from './common/constants/env.constants.ts';
import { prisma } from './lib/prisma.ts';
import app from './server.ts';
import { attachArcadeWs } from './ws/arcadeRooms.ts';

const SERVER_START_MESSAGE = `Express server started on port: ${Env.PORT}`;

try {
  await prisma.$connect();
} catch (err) {
  logger.err(err, true);
  process.exit(1);
}

const httpServer = http.createServer(app);
attachArcadeWs(httpServer);

httpServer.listen(Env.PORT, () => {
  logger.info(SERVER_START_MESSAGE);
});
