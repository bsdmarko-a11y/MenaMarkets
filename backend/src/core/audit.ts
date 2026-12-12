// core/audit.ts — OWNER: Lead. Append-only, hash-chained audit trail (hard rule 5, GEN-06, GEN-07).
// Call audit() for every staff action, every config change, every blocked attempt, every status change.
import { all, get, run, now } from './db.ts';
import { sha256 } from './crypto.ts';
import { redact } from './logger.ts';
import type { AuthUser } from './contracts.ts';

export interface AuditInput {
  actor?: AuthUser | { id: string; role: string } | null;   // null = system
  action: string;                                            // dotted: 'kyc.approved', 'order.blocked', 'withdrawal.approved'
  entity?: string; entityId?: string;
  details?: unknown;                                         // redacted automatically; never put raw documents/bank/card data here
  ip?: string | null;
}

export function audit(a: AuditInput): number {
  const ts = now();
  const details = a.details === undefined ? null : JSON.stringify(redact(a.details));
  const prev = get<{ hash: string }>('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1')?.hash ?? 'GENESIS';
  const hash = sha256(JSON.stringify([prev, ts, a.actor?.id ?? null, a.action, a.entity ?? null, a.entityId ?? null, details]));
  return Number(run(
    'INSERT INTO audit_log (ts, actor_id, actor_role, action, entity, entity_id, details_json, ip, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?)',
    ts, a.actor?.id ?? null, a.actor?.role ?? 'system', a.action, a.entity ?? null, a.entityId ?? null, details, a.ip ?? null, prev, hash).lastInsertRowid);
}

export function auditTrail(filter: { entity?: string; entityId?: string; action?: string; actorId?: string; fromTs?: number; toTs?: number; limit?: number } = {}) {
  const where: string[] = ['ts >= ?', 'ts <= ?']; const p: any[] = [filter.fromTs ?? 0, filter.toTs ?? Number.MAX_SAFE_INTEGER];
  if (filter.entity) { where.push('entity = ?'); p.push(filter.entity); }
  if (filter.entityId) { where.push('entity_id = ?'); p.push(filter.entityId); }
  if (filter.action) { where.push('action LIKE ?'); p.push(filter.action.replace('*', '%')); }
  if (filter.actorId) { where.push('actor_id = ?'); p.push(filter.actorId); }
  p.push(Math.min(filter.limit ?? 200, 5000));
  return all<any>(`SELECT id, ts, actor_id, actor_role, action, entity, entity_id, details_json, ip FROM audit_log WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`, ...p)
    .map((r) => ({ id: r.id, ts: r.ts, actorId: r.actor_id, actorRole: r.actor_role, action: r.action, entity: r.entity, entityId: r.entity_id,
      details: r.details_json ? JSON.parse(r.details_json) : null, ip: r.ip }));
}

/** Proves no audit row was altered or removed. */
export function verifyAuditChain(): { ok: boolean; rows: number; brokenAt: number | null } {
  let prev = 'GENESIS'; let rows = 0;
  for (const r of all<any>('SELECT * FROM audit_log ORDER BY id')) {
    rows++;
    const h = sha256(JSON.stringify([prev, r.ts, r.actor_id, r.action, r.entity, r.entity_id, r.details_json]));
    if (r.prev_hash !== prev || r.hash !== h) return { ok: false, rows, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, rows, brokenAt: null };
}
