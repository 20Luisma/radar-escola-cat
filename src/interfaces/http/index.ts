import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RadarService } from '../../application/radarService.js';
import { AtomicDiskCache } from '../../infrastructure/cache.js';
import { loadConfig } from '../../infrastructure/config.js';
import { ErrorLogger } from '../../infrastructure/logger.js';
import { SlidingWindowRateLimiter } from '../../infrastructure/rateLimiter.js';
import { SocrataClient } from '../../infrastructure/socrataClient.js';
import { createHttpServer } from './server.js';

const config = loadConfig();
const logger = new ErrorLogger(config.logDir, config.sentryDsn);
const cache = new AtomicDiskCache(config.cacheDir);
const socrataClient = new SocrataClient({ config, cache, logger });
const radarService = new RadarService(socrataClient);
const rateLimiter = new SlidingWindowRateLimiter();
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(currentDir, '../../../public');

process.on('uncaughtException', (err) => {
  logger.error('uncaught_exception', { error: err.message });
});

process.on('unhandledRejection', (reason) => {
  logger.error('unhandled_rejection', {
    error: reason instanceof Error ? reason.message : String(reason)
  });
});

const server = createHttpServer({ config, logger, publicDir, radarService, rateLimiter });

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use.`);
  } else {
    console.error(`Server error: ${err.message}`);
  }
  logger.error('server_listen_failed', { code: err.code ?? null, error: err.message });
  process.exitCode = 1;
});

server.listen(config.port, config.host, () => {
  logger.info('server_started', {
    host: config.host,
    port: config.port,
    mode: config.offlineFixtures ? 'fixtures' : 'live'
  });
  console.log(`Radar Escola CAT listening at http://${config.host}:${config.port}`);
});
