// core/boot.ts — OWNER: Lead. Builds the whole backend (used by main.ts, by tests and by QA).
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDb, closeDb } from './db.ts';
import { initCrypto } from './crypto.ts';
import { initLogger, log } from './logger.ts';
import { initConfig } from './config.ts';
import { buildApp, resetRateLimits, type App } from './http.ts';
import { jobs } from './jobs.ts';
import { bus } from './events.ts';
import { hub } from './hub.ts';
import { priceCache } from './priceCache.ts';
import { clearServices, provide } from './registry.ts';
import { resetLedgerCaches } from './ledger.ts';
import type { Services } from './contracts.ts';

const here = dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.MM_DATA_DIR ?? join(here, '..', '..', '..', 'data');

/** What every module exports from modules/<name>/index.ts */
export interface Module {
  name: string;
  /** Add routes, provide() the service, subscribe to bus events, register job handlers. Must not call other services yet. */
  register(app: App): void | Promise<void>;
  /** Called after ALL modules registered: start timers/feeds, seed data. Other services are available here. */
  start?(): void | Promise<void>;
  stop?(): void | Promise<void>;
}

export type ModuleName = 'identity' | 'funding' | 'trading' | 'partners' | 'backoffice';
const LOADERS: Record<ModuleName, () => Promise<{ default: Module }>> = {
  identity: () => import('../modules/identity/index.ts'),
  funding: () => import('../modules/funding/index.ts'),
  trading: () => import('../modules/trading/index.ts'),
  partners: () => import('../modules/partners/index.ts'),
  backoffice: () => import('../modules/backoffice/index.ts'),
};

export interface BootOptions {
  dbPath?: string;                 // default data/menamarkets.db ; ':memory:' for tests
  modules?: ModuleName[];          // default: all
  fakes?: Partial<Services>;       // tests: stand-ins for modules that are not loaded
  serveWeb?: boolean;
  quietLogs?: boolean;
  logFile?: string | null;
  startJobs?: boolean;             // default true
}
export interface Booted { app: App; modules: Module[]; stop(): Promise<void>; }

export async function boot(opts: BootOptions = {}): Promise<Booted> {
  const dbPath = opts.dbPath ?? join(DATA_DIR, 'menamarkets.db');
  const mem = dbPath === ':memory:';
  // full reset of process-level state so tests can boot repeatedly
  bus.reset(); clearServices(); priceCache.reset(); resetLedgerCaches(); resetRateLimits();
  initLogger({ file: opts.logFile === undefined ? (mem ? null : join(DATA_DIR, 'logs', 'app.log')) : opts.logFile, quiet: opts.quietLogs ?? mem });
  initCrypto(mem ? null : join(dirname(dbPath), 'master.key'));
  initDb(dbPath);
  initConfig();
  const app = await buildApp({ serveWeb: opts.serveWeb });
  for (const [k, v] of Object.entries(opts.fakes ?? {})) provide(k as keyof Services, v as any);

  const names = opts.modules ?? (Object.keys(LOADERS) as ModuleName[]);
  const modules: Module[] = [];
  for (const n of names) {
    const m = (await LOADERS[n]()).default;
    await m.register(app);
    modules.push(m);
  }
  for (const m of modules) await m.start?.();
  if (opts.startJobs ?? true) jobs.start();
  await app.ready();
  log.info('backend booted', { modules: modules.map((m) => m.name), db: mem ? ':memory:' : dbPath });

  return {
    app, modules,
    async stop() {
      jobs.stop();
      for (const m of [...modules].reverse()) { try { await m.stop?.(); } catch (e) { log.error('module stop failed', e); } }
      hub.closeAll();
      await app.close();
      closeDb();
    },
  };
}
