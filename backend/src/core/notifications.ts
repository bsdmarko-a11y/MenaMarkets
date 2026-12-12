// core/notifications.ts — OWNER: Lead. In-app alerts only (there is no mail server). Stored bilingual, pushed live.
import { all, get, run, now } from './db.ts';
import { hub } from './hub.ts';

export type NotificationType = 'fill' | 'margin_call' | 'stop_out' | 'deposit' | 'withdrawal' | 'kyc' | 'commission' | 'price_alert' | 'account' | 'system';
export type Severity = 'info' | 'success' | 'warning' | 'danger';
export interface NotifyInput {
  userId: string; type: NotificationType; severity?: Severity;
  title: { en: string; ar: string };
  body?: { en: string; ar: string };
  data?: Record<string, unknown>;       // ids/amounts for deep links. NEVER documents, bank or card details.
}

/** Store the alert and push it to every device the user has open (appears without a page refresh). */
export function notify(n: NotifyInput): number {
  const ts = now();
  const id = Number(run(
    'INSERT INTO notifications (user_id, type, severity, title_en, title_ar, body_en, body_ar, data_json, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    n.userId, n.type, n.severity ?? 'info', n.title.en, n.title.ar, n.body?.en ?? '', n.body?.ar ?? '', n.data ? JSON.stringify(n.data) : null, ts).lastInsertRowid);
  hub.toUser(n.userId, 'notification', { id, type: n.type, severity: n.severity ?? 'info', title: n.title, body: n.body ?? { en: '', ar: '' }, data: n.data ?? null, createdAt: ts, readAt: null });
  return id;
}

const shape = (r: any) => ({ id: r.id, type: r.type, severity: r.severity, title: { en: r.title_en, ar: r.title_ar }, body: { en: r.body_en, ar: r.body_ar },
  data: r.data_json ? JSON.parse(r.data_json) : null, createdAt: r.created_at, readAt: r.read_at });

export function listNotifications(userId: string, opts: { limit?: number; beforeId?: number } = {}) {
  return all<any>('SELECT * FROM notifications WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT ?', userId, opts.beforeId ?? Number.MAX_SAFE_INTEGER, Math.min(opts.limit ?? 50, 200)).map(shape);
}
export const unreadCount = (userId: string) => get<{ c: number }>('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read_at IS NULL', userId)!.c;
export function markRead(userId: string, id: number | 'all') {
  if (id === 'all') run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), userId);
  else run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND id = ? AND read_at IS NULL', now(), userId, id);
}
