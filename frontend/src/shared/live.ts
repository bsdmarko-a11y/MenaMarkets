// shared/live.ts — OWNER: Lead. One WebSocket for the whole app (prices, alerts, dashboards). Auto-reconnects.
//   const off = live.subscribe('prices', (msg) => …)          // msg = { ch:'prices', d:[[symbol,bid,ask,ts,seq],…] }  RAW feed quotes
//   const off = live.onUser('notification', (d) => …)         // messages for the signed-in user: {ch:'user', type, d}
//   useLive('prices', handler) / useUserEvent('notification', handler) in React components
import { useEffect, useRef } from 'react';
import { getToken, onTokenChange } from './api';

type Handler = (msg: any) => void;
const channelHandlers = new Map<string, Set<Handler>>();
const userHandlers = new Map<string, Set<Handler>>();
const statusHandlers = new Set<(connected: boolean) => void>();
let ws: WebSocket | null = null;
let connected = false;
let retry = 0;
let timer: number | undefined;

function url() { return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`; }

function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  ws = new WebSocket(url());
  ws.onopen = () => {
    retry = 0; connected = true; statusHandlers.forEach((h) => h(true));
    const t = getToken();
    if (t) ws!.send(JSON.stringify({ op: 'auth', token: t }));
    else if (channelHandlers.size) ws!.send(JSON.stringify({ op: 'sub', ch: [...channelHandlers.keys()] }));
  };
  ws.onmessage = (ev) => {
    let m: any; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.op === 'auth_ok' || (m.op === 'error' && m.code === 'unauthorized')) {
      if (channelHandlers.size) ws!.send(JSON.stringify({ op: 'sub', ch: [...channelHandlers.keys()] }));
      return;
    }
    if (m.ch === 'user') { userHandlers.get(m.type)?.forEach((h) => h(m.d)); userHandlers.get('*')?.forEach((h) => h(m)); return; }
    if (m.ch) channelHandlers.get(m.ch)?.forEach((h) => h(m));
  };
  ws.onclose = () => {
    connected = false; statusHandlers.forEach((h) => h(false)); ws = null;
    window.clearTimeout(timer);
    timer = window.setTimeout(connect, Math.min(8000, 400 * 2 ** retry++));
  };
  ws.onerror = () => { try { ws?.close(); } catch { /* ignore */ } };
}

// Re-authenticate the socket when the user logs in or out.
onTokenChange(() => { try { ws?.close(); } catch { /* ignore */ } });

export const live = {
  subscribe(ch: string, handler: Handler): () => void {
    let set = channelHandlers.get(ch);
    const isNew = !set;
    if (!set) { set = new Set(); channelHandlers.set(ch, set); }
    set.add(handler);
    connect();
    if (isNew && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 'sub', ch: [ch] }));
    return () => {
      set!.delete(handler);
      if (set!.size === 0) { channelHandlers.delete(ch); if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 'unsub', ch: [ch] })); }
    };
  },
  onUser(type: string, handler: Handler): () => void {
    let set = userHandlers.get(type); if (!set) { set = new Set(); userHandlers.set(type, set); }
    set.add(handler); connect();
    return () => { set!.delete(handler); };
  },
  onStatus(handler: (connected: boolean) => void): () => void { statusHandlers.add(handler); handler(connected); return () => { statusHandlers.delete(handler); }; },
  isConnected: () => connected,
};

export function useLive(ch: string, handler: Handler): void {
  const ref = useRef(handler); ref.current = handler;
  useEffect(() => live.subscribe(ch, (m) => ref.current(m)), [ch]);
}
export function useUserEvent(type: string, handler: Handler): void {
  const ref = useRef(handler); ref.current = handler;
  useEffect(() => live.onUser(type, (d) => ref.current(d)), [type]);
}
