// core/jobs.ts — OWNER: Lead. Durable background job runner with automatic retries (exponential backoff),
// plus simple recurring schedules. Jobs survive a restart because they live in the jobs table.
// Handlers MUST be idempotent: a job can run again after a crash (use ledger idempotency keys).
import { all, get, run, now } from './db.ts';
import { log } from './logger.ts';

type Handler = (payload: any, job: { id: number; attempts: number }) => void | Promise<void>;
const handlers = new Map<string, Handler>();
let timer: NodeJS.Timeout | null = null;
let running = false;
const schedules: Array<{ name: string; everyMs: number; fn: () => void | Promise<void>; next: number }> = [];
const dailies: Array<{ name: string; hhmmUtc: string; fn: (dateStr: string) => void | Promise<void>; lastRun: string | null }> = [];

export const jobs = {
  /** Register the function that performs jobs of this type. */
  register(type: string, handler: Handler): void { handlers.set(type, handler); },

  /** Queue a job. With dedupeKey the same job is queued at most once, ever. Returns false if it was a duplicate. */
  enqueue(type: string, payload: unknown, opts: { dedupeKey?: string; delayMs?: number; maxAttempts?: number } = {}): boolean {
    const r = run('INSERT OR IGNORE INTO jobs (type, dedupe_key, payload_json, run_at, max_attempts, created_at) VALUES (?,?,?,?,?,?)',
      type, opts.dedupeKey ?? null, JSON.stringify(payload ?? {}), now() + (opts.delayMs ?? 0), opts.maxAttempts ?? 8, now());
    return Number(r.changes) > 0;
  },

  /** Run fn every everyMs (in-process, not persisted). */
  every(name: string, everyMs: number, fn: () => void | Promise<void>): void { schedules.push({ name, everyMs, fn, next: now() + everyMs }); },

  /** Run fn once per UTC day at HH:MM (e.g. swap rollover, nightly reconciliation). fn gets the date 'YYYY-MM-DD'. */
  dailyAtUtc(name: string, hhmmUtc: string | (() => string), fn: (dateStr: string) => void | Promise<void>): void {
    dailies.push({ name, get hhmmUtc() { return typeof hhmmUtc === 'function' ? hhmmUtc() : hhmmUtc; }, fn, lastRun: null } as any);
  },

  start(pollMs = 200): void {
    if (timer) return;
    // jobs left 'running' by a crash go back to the queue
    run("UPDATE jobs SET status = 'queued' WHERE status = 'running'");
    timer = setInterval(() => { void tick(); }, pollMs);
    timer.unref?.();
  },
  stop(): void { if (timer) clearInterval(timer); timer = null; },

  /** Process everything that is due right now (used by tests and the demo to avoid waiting). */
  async drain(): Promise<void> { for (let i = 0; i < 50; i++) { const n = await tick(true); if (n === 0) break; } },

  stats() {
    const rows = all<{ status: string; c: number }>('SELECT status, COUNT(*) c FROM jobs GROUP BY status');
    return Object.fromEntries(rows.map((r) => [r.status, r.c]));
  },
};

async function tick(force = false): Promise<number> {
  if (running && !force) return 0;
  running = true;
  let done = 0;
  try {
    const t = now();
    for (const s of schedules) {
      if (t >= s.next) { s.next = t + s.everyMs; try { await s.fn(); } catch (e) { log.error(`schedule ${s.name} failed`, e); } }
    }
    const d = new Date(t); const today = d.toISOString().slice(0, 10); const hhmm = d.toISOString().slice(11, 16);
    for (const s of dailies) {
      if (s.lastRun !== today && hhmm >= s.hhmmUtc) {
        if (s.lastRun === null && hhmm > s.hhmmUtc && !force) { /* first tick after boot later than the time: still run once today */ }
        s.lastRun = today;
        try { await s.fn(today); } catch (e) { log.error(`daily ${s.name} failed`, e); }
      }
    }
    const due = all<any>("SELECT * FROM jobs WHERE status = 'queued' AND run_at <= ? ORDER BY run_at, id LIMIT 100", t);
    for (const j of due) {
      const h = handlers.get(j.type);
      if (!h) continue; // handler not registered (yet): leave queued
      run("UPDATE jobs SET status = 'running', attempts = attempts + 1 WHERE id = ?", j.id);
      try {
        await h(JSON.parse(j.payload_json), { id: j.id, attempts: j.attempts + 1 });
        run("UPDATE jobs SET status = 'done', finished_at = ?, last_error = NULL WHERE id = ?", now(), j.id);
      } catch (e: any) {
        const attempts = j.attempts + 1;
        if (attempts >= j.max_attempts) {
          run("UPDATE jobs SET status = 'failed', finished_at = ?, last_error = ? WHERE id = ?", now(), String(e?.message ?? e).slice(0, 500), j.id);
          log.error(`job ${j.type}#${j.id} failed permanently`, e);
        } else {
          const backoff = Math.min(60_000, 250 * 2 ** attempts);
          run("UPDATE jobs SET status = 'queued', run_at = ?, last_error = ? WHERE id = ?", now() + backoff, String(e?.message ?? e).slice(0, 500), j.id);
        }
      }
      done++;
    }
  } finally { running = false; }
  return done;
}

export const jobById = (id: number) => get<any>('SELECT * FROM jobs WHERE id = ?', id);
