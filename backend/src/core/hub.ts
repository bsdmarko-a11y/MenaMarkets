// core/hub.ts — OWNER: Lead. The live push channel (WebSocket at /ws) for prices, alerts and dashboards.
//
// Client → server (JSON):  {op:'auth', token}   {op:'sub', ch:['prices','dealing']}   {op:'unsub', ch:[...]}   {op:'ping'}
// Server → client (JSON):  {ch:'prices', d:[[symbol,bid,ask,ts,seq],...]}            (public; RAW feed quotes, batched)
//                          {ch:'user', type:'notification'|'account'|'positions'|..., d:{...}}  (only to the authenticated user)
//                          {ch:'dealing'|'backoffice', type, d}                       (staff channels, role-checked)
//                          {op:'auth_ok', userId, role} | {op:'error', code} | {op:'pong'}
//
// A broadcast is serialised ONCE and the same string is sent to every subscriber, so 5,000 traders cost one
// JSON.stringify per batch. Slow clients are skipped (bufferedAmount check) instead of slowing everybody down.
import type { WebSocket } from 'ws';
import { services } from './registry.ts';
import type { AuthUser, Role } from './contracts.ts';
import { log } from './logger.ts';

interface Conn { ws: WebSocket; user: AuthUser | null; channels: Set<string>; }

const conns = new Set<Conn>();
const byChannel = new Map<string, Set<Conn>>();
const byUser = new Map<string, Set<Conn>>();

const PUBLIC_CHANNELS = new Set(['prices']);
const STAFF_CHANNELS: Record<string, Role[]> = {
  dealing: ['dealer', 'admin', 'compliance'],
  backoffice: ['support', 'dealer', 'compliance', 'finance', 'admin'],
};
const MAX_BUFFERED = 1_000_000; // bytes; beyond this the client is too slow and messages are dropped for it

function send(c: Conn, text: string) {
  if (c.ws.readyState !== 1) return;
  if (c.ws.bufferedAmount > MAX_BUFFERED) return;
  c.ws.send(text);
}

function subscribe(c: Conn, ch: string) {
  if (!PUBLIC_CHANNELS.has(ch)) {
    const roles = STAFF_CHANNELS[ch];
    if (!roles || !c.user || !roles.includes(c.user.role)) { send(c, JSON.stringify({ op: 'error', code: 'forbidden_channel', ch })); return; }
  }
  c.channels.add(ch);
  let set = byChannel.get(ch); if (!set) { set = new Set(); byChannel.set(ch, set); }
  set.add(c);
  for (const fn of onSubscribe) { try { fn(ch, (msg) => send(c, JSON.stringify(msg))); } catch (e) { log.error('hub onSubscribe failed', e); } }
}

const onSubscribe: Array<(ch: string, reply: (msg: unknown) => void) => void> = [];

export const hub = {
  /** Called by the HTTP layer for each new socket. */
  accept(ws: WebSocket): void {
    const c: Conn = { ws, user: null, channels: new Set() };
    conns.add(c);
    ws.on('message', (raw) => {
      let m: any;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (m?.op === 'ping') return send(c, '{"op":"pong"}');
      if (m?.op === 'auth' && typeof m.token === 'string') {
        const u = services.identity?.verifySession(m.token) ?? null;
        if (!u) return send(c, JSON.stringify({ op: 'error', code: 'unauthorized' }));
        c.user = u;
        let set = byUser.get(u.id); if (!set) { set = new Set(); byUser.set(u.id, set); }
        set.add(c);
        return send(c, JSON.stringify({ op: 'auth_ok', userId: u.id, role: u.role }));
      }
      if (m?.op === 'sub' && Array.isArray(m.ch)) { for (const ch of m.ch.slice(0, 10)) subscribe(c, String(ch)); return; }
      if (m?.op === 'unsub' && Array.isArray(m.ch)) { for (const ch of m.ch) { c.channels.delete(ch); byChannel.get(ch)?.delete(c); } }
    });
    const drop = () => {
      conns.delete(c);
      for (const ch of c.channels) byChannel.get(ch)?.delete(c);
      if (c.user) { const s = byUser.get(c.user.id); s?.delete(c); if (s && s.size === 0) byUser.delete(c.user.id); }
    };
    ws.on('close', drop); ws.on('error', drop);
  },

  /** Broadcast to every subscriber of a channel (serialised once). */
  toChannel(ch: string, msg: unknown): void {
    const set = byChannel.get(ch); if (!set || set.size === 0) return;
    const text = JSON.stringify(msg);
    for (const c of set) send(c, text);
  },

  /** Push to every open socket of one user (all devices). Message is wrapped as {ch:'user', type, d}. */
  toUser(userId: string, type: string, d: unknown): void {
    const set = byUser.get(userId); if (!set) return;
    const text = JSON.stringify({ ch: 'user', type, d });
    for (const c of set) send(c, text);
  },

  /** Register a callback that sends a snapshot to a client right after it subscribes to a channel. */
  onSubscribe(fn: (ch: string, reply: (msg: unknown) => void) => void): void { onSubscribe.push(fn); },

  isOnline: (userId: string) => byUser.has(userId),
  stats: () => ({ connections: conns.size, authenticated: byUser.size, channels: Object.fromEntries([...byChannel].map(([k, v]) => [k, v.size])) }),
  closeAll(): void { for (const c of conns) { try { c.ws.close(); } catch { /* ignore */ } } conns.clear(); byChannel.clear(); byUser.clear(); },
};
