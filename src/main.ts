import logger from 'jet-logger';

import { Env } from './common/constants/env.constants.ts';
import { prisma } from './lib/prisma.ts';
import server from './server.ts';

const SERVER_START_MESSAGE = `Express server started on port: ${Env.PORT}`;

try {
  await prisma.$connect();
} catch (err) {
  logger.err(err, true);
  process.exit(1);
}

server.listen(Env.PORT, (err) => {
  if (err) {
    logger.err(err.message);
  } else {
    logger.info(SERVER_START_MESSAGE);
  }
});
