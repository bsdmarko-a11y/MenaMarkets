// shared/api.ts — OWNER: Lead. The only way the front end talks to the backend.
//   await api.get('/api/wallet')
//   await api.post('/api/funding/deposits', body, { idempotent: true })   // adds an Idempotency-Key header
//   await api.post(url, body, { idempotencyKey })                          // reuse the SAME key when retrying the SAME action
//   await api.upload('/api/kyc/documents', formData)
// Errors are thrown as ApiError { status, code, message, details }.

const TOKEN_KEY = 'mm.token';
let token: string | null = sessionStorage.getItem(TOKEN_KEY);
const listeners = new Set<() => void>();

export function getToken(): string | null { return token; }
export function setToken(t: string | null): void {
  token = t;
  if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY);
  listeners.forEach((l) => l());
}
export function onTokenChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

export class ApiError extends Error {
  status: number; code: string; details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message); this.status = status; this.code = code; this.details = details;
  }
}

export const newIdempotencyKey = (): string => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);

interface Opts { idempotent?: boolean; idempotencyKey?: string; signal?: AbortSignal; }

async function request<T>(method: string, url: string, body?: unknown, opts: Opts = {}, isForm = false): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isForm && body !== undefined) headers['Content-Type'] = 'application/json';
  const key = opts.idempotencyKey ?? (opts.idempotent ? newIdempotencyKey() : undefined);
  if (key) headers['Idempotency-Key'] = key;
  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: isForm ? (body as FormData) : body !== undefined ? JSON.stringify(body) : undefined, signal: opts.signal });
  } catch {
    throw new ApiError(0, 'network', 'Network problem. Check your connection and try again.');
  }
  const ct = res.headers.get('content-type') ?? '';
  const data: any = ct.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    if (res.status === 401 && token) setToken(null);
    throw new ApiError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? res.statusText, data?.error?.details);
  }
  return data as T;
}

export const api = {
  get: <T = any>(url: string, opts?: Opts) => request<T>('GET', url, undefined, opts),
  post: <T = any>(url: string, body?: unknown, opts?: Opts) => request<T>('POST', url, body ?? {}, opts),
  put: <T = any>(url: string, body?: unknown, opts?: Opts) => request<T>('PUT', url, body ?? {}, opts),
  patch: <T = any>(url: string, body?: unknown, opts?: Opts) => request<T>('PATCH', url, body ?? {}, opts),
  del: <T = any>(url: string, opts?: Opts) => request<T>('DELETE', url, undefined, opts),
  upload: <T = any>(url: string, form: FormData, opts?: Opts) => request<T>('POST', url, form, opts, true),
  /** Download a file that needs the auth header (PDF statements, receipts, exports). */
  async download(url: string, filename: string): Promise<void> {
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new ApiError(res.status, 'download_failed', 'Download failed');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
};

// ── Money and number formatting (always Latin digits, left-to-right, so prices read the same in Arabic) ──
/** 123456 minor units → "1,234.56" */
export function money(minor: number | null | undefined, currency?: string): string {
  if (minor == null) return '—';
  const s = (minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${s} ${currency}` : s;
}
export const price = (v: number | null | undefined, digits: number): string => (v == null ? '—' : v.toFixed(digits));
export const lots = (volumeCl: number): string => (volumeCl / 100).toFixed(2);
export const dateTime = (ts: number | null | undefined): string => (ts ? new Date(ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const dateOnly = (ts: number | null | undefined): string => (ts ? new Date(ts).toLocaleDateString('en-GB', { dateStyle: 'medium' }) : '—');
