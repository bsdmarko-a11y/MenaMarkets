// core/db.ts — OWNER: Lead. SQLite (node:sqlite) behind a tiny facade so Postgres can replace it later.
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = join(here, '..', 'db', 'schema');

let _db: DatabaseSync | null = null;
let _depth = 0;
const _stmts = new Map<string, StatementSync>();

/** Open (or create) the database and apply every schema file in backend/src/db/schema in name order. */
export function initDb(path: string): DatabaseSync {
  if (_db) closeDb();
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  for (const f of readdirSync(SCHEMA_DIR).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(SCHEMA_DIR, f), 'utf8'));
  }
  _db = db;
  _depth = 0;
  _stmts.clear();
  return db;
}

export function closeDb(): void {
  if (_db) { try { _db.close(); } catch { /* already closed */ } }
  _db = null; _stmts.clear(); _depth = 0;
}

export function getDb(): DatabaseSync {
  if (!_db) throw new Error('Database not initialised: call initDb() first');
  return _db;
}

/** Cached prepared statement. */
export function sql(text: string): StatementSync {
  let s = _stmts.get(text);
  if (!s) { s = getDb().prepare(text); _stmts.set(text, s); }
  return s;
}

type Param = string | number | bigint | null | Uint8Array;
export function run(text: string, ...params: Param[]) { return sql(text).run(...params); }
export function get<T = any>(text: string, ...params: Param[]): T | undefined { return sql(text).get(...params) as T | undefined; }
export function all<T = any>(text: string, ...params: Param[]): T[] { return sql(text).all(...params) as T[]; }

/**
 * Run fn inside a transaction. Nested calls use savepoints, so a throw rolls back only the inner work
 * if the caller catches it. Everything is synchronous: one transaction = one atomic step, and because the
 * process is single-threaded no other request can interleave (this is what makes "never filled twice" hold).
 * fn MUST be synchronous (do not pass an async function).
 */
export function tx<T>(fn: () => T): T {
  const db = getDb();
  const depth = _depth;
  db.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT sp_${depth}`);
  _depth++;
  try {
    const out = fn();
    if (out instanceof Promise) throw new Error('tx(fn): fn must be synchronous');
    _depth--;
    db.exec(depth === 0 ? 'COMMIT' : `RELEASE sp_${depth}`);
    return out;
  } catch (e) {
    _depth--;
    try { db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO sp_${depth}; RELEASE sp_${depth}`); } catch { /* ignore */ }
    throw e;
  }
}

export const now = () => Date.now();
