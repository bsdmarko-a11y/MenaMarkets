// core/http.ts — OWNER: Lead. Fastify app, auth guards, error format, rate limiting, idempotent requests.
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from './errors.ts';
import { log, redact } from './logger.ts';
import { hub } from './hub.ts';
import { hasService, services } from './registry.ts';
import { STAFF_ROLES, type AuthUser, type Role } from './contracts.ts';
import { get, run, now, tx } from './db.ts';
import { sha256 } from './crypto.ts';
import { publicConfig } from './config.ts';
import { listNotifications, markRead, unreadCount } from './notifications.ts';
import { audit } from './audit.ts';

const here = dirname(fileURLToPath(import.meta.url));
const WEB_DIST = join(here, '..', '..', '..', 'frontend', 'dist');
const QA_REPORT = join(here, '..', '..', '..', 'qa', 'report', 'latest.json');

export type App = FastifyInstance;

/** Bearer token of the request, or null. */
export function bearer(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  if (h && h.startsWith('Bearer ')) return h.slice(7).trim();
  return null;
}
export const clientIp = (req: FastifyRequest): string => req.ip ?? 'unknown';

/** The signed-in user, or throws 401. */
export function requireAuth(req: FastifyRequest): AuthUser {
  const cached = (req as any).mmUser as AuthUser | undefined;
  if (cached) return cached;
  const token = bearer(req);
  const user = token && hasService('identity') ? services.identity.verifySession(token) : null;
  if (!user) throw new AppError(401, 'unauthorized', 'Please sign in');
  (req as any).mmUser = user;
  return user;
}
/** The signed-in user with one of the roles, or throws 403 (and audits the blocked attempt). */
export function requireRole(req: FastifyRequest, ...roles: Role[]): AuthUser {
  const u = requireAuth(req);
  if (!roles.includes(u.role)) {
    audit({ actor: u, action: 'access.denied', entity: 'route', entityId: `${req.method} ${req.routeOptions?.url ?? req.url}`, ip: clientIp(req) });
    throw new AppError(403, 'forbidden', 'You do not have access to this');
  }
  return u;
}
export const requireStaff = (req: FastifyRequest) => requireRole(req, ...STAFF_ROLES);
export const optionalAuth = (req: FastifyRequest): AuthUser | null => { try { return requireAuth(req); } catch { return null; } };

// ── Rate limiting (fixed window, in memory) ──
const buckets = new Map<string, { count: number; resetAt: number }>();
/** Throws 429 when `key` was used more than `max` times within `windowMs`. */
export function rateLimit(key: string, max: number, windowMs: number): void {
  const t = now();
  let b = buckets.get(key);
  if (!b || b.resetAt <= t) { b = { count: 0, resetAt: t + windowMs }; buckets.set(key, b); }
  b.count++;
  if (b.count > max) throw new AppError(429, 'rate_limited', 'Too many attempts. Please wait and try again.', { retryAfterMs: b.resetAt - t });
  if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.resetAt <= t) buckets.delete(k);
}
export function resetRateLimits() { buckets.clear(); }

/**
 * Run a money-moving request exactly once per (scope, key).
 * The same key with the same body returns the ORIGINAL result; with a different body it is rejected.
 * fn runs inside one transaction with the key record, so a crash leaves nothing half-done.
 */
export function idempotent<T>(scope: string, key: string | undefined | null, body: unknown, fn: () => T): { result: T; replayed: boolean } {
  if (!key || typeof key !== 'string' || key.length < 8 || key.length > 200)
    throw new AppError(400, 'idempotency.key_required', 'An Idempotency-Key header (8-200 characters) is required');
  const hash = sha256(JSON.stringify(body ?? null));
  const prior = get<{ request_hash: string; status: string; response_json: string | null }>(
    'SELECT request_hash, status, response_json FROM idempotency_keys WHERE scope = ? AND key = ?', scope, key);
  if (prior) {
    if (prior.request_hash !== hash) throw new AppError(422, 'idempotency.key_reused', 'This Idempotency-Key was already used for a different request');
    return { result: JSON.parse(prior.response_json ?? 'null') as T, replayed: true };
  }
  const result = tx(() => {
    run("INSERT INTO idempotency_keys (scope, key, request_hash, status, created_at) VALUES (?,?,?,'in_progress',?)", scope, key, hash, now());
    const r = fn();
    run("UPDATE idempotency_keys SET status = 'done', response_json = ? WHERE scope = ? AND key = ?", JSON.stringify(r ?? null), scope, key);
    return r;
  });
  return { result, replayed: false };
}
export const idemKey = (req: FastifyRequest): string | undefined => (req.headers['idempotency-key'] as string | undefined) ?? (req.body as any)?.idempotencyKey;

export async function buildApp(opts: { serveWeb?: boolean } = {}): Promise<App> {
  const app = Fastify({ logger: false, bodyLimit: 1_000_000, trustProxy: false });
  await app.register(websocket, { options: { maxPayload: 16 * 1024 } });
  await app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024, files: 4 } });

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, details: err.details ?? undefined } });
    }
    if (err?.validation || err?.statusCode === 400) return reply.status(400).send({ error: { code: 'bad_request', message: 'Invalid request' } });
    if (err?.statusCode === 413) return reply.status(413).send({ error: { code: 'too_large', message: 'File or request too large' } });
    // Never leak internals or client data in an error response; the log line is redacted.
    log.error('unhandled error', { route: `${req.method} ${req.routeOptions?.url ?? req.url}`, err: redact(err), stack: String(err?.stack ?? '').split('\n').slice(0, 6) });
    return reply.status(500).send({ error: { code: 'internal', message: 'Something went wrong. Please try again.' } });
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || req.url.startsWith('/ws')) return reply.status(404).send({ error: { code: 'not_found', message: 'Not found' } });
    if (opts.serveWeb && existsSync(join(WEB_DIST, 'index.html'))) return reply.sendFile('index.html');
    return reply.status(404).send({ error: { code: 'not_found', message: 'Not found' } });
  });

  // Security headers on every response.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cache-Control', reply.getHeader('Cache-Control') ?? 'no-store');
  });

  app.get('/ws', { websocket: true }, (socket) => hub.accept(socket as any));

  // ── Core routes ──
  app.get('/api/health', async () => ({ ok: true, ts: now(), hub: hub.stats() }));
  app.get('/api/public/config', async (_req, reply) => { reply.header('Cache-Control', 'no-cache'); return publicConfig(); });

  app.get('/api/notifications', async (req) => {
    const u = requireAuth(req); const q = req.query as any;
    return { items: listNotifications(u.id, { limit: Number(q.limit) || 50, beforeId: q.beforeId ? Number(q.beforeId) : undefined }), unread: unreadCount(u.id) };
  });
  app.post('/api/notifications/read', async (req) => {
    const u = requireAuth(req); const b = (req.body ?? {}) as any;
    markRead(u.id, b.id === 'all' || b.id == null ? 'all' : Number(b.id));
    return { unread: unreadCount(u.id) };
  });

  // Hard-rules test report written by QA (Agent 8) to qa/report/latest.json; shown on /report.
  app.get('/api/qa/report', async (_req, reply) => {
    if (!existsSync(QA_REPORT)) return reply.status(404).send({ error: { code: 'no_report', message: 'No test report yet. Run: npm run qa' } });
    reply.header('Content-Type', 'application/json; charset=utf-8');
    return reply.send(readFileSync(QA_REPORT, 'utf8'));
  });

  if (opts.serveWeb && existsSync(WEB_DIST)) {
    await app.register(fastifyStatic, { root: WEB_DIST, wildcard: false, cacheControl: false });
  }
  return app;
}
