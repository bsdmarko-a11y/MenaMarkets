// main.ts — OWNER: Lead. Starts the Mena Markets backend: API + WebSocket + trading engine + jobs, and serves the built web app.
import { boot } from './core/boot.ts';
import { log } from './core/logger.ts';

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? '127.0.0.1';

const booted = await boot({ serveWeb: true });
await booted.app.listen({ port, host });
log.info(`Mena Markets is running on http://${host}:${port}`);

let stopping = false;
async function shutdown() {
  if (stopping) return; stopping = true;
  log.info('shutting down');
  await booted.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (e) => log.error('unhandledRejection', e));
process.on('uncaughtException', (e) => log.error('uncaughtException', e));
