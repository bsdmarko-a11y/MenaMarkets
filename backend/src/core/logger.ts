// core/logger.ts — OWNER: Lead. The ONLY way to log. Everything is redacted before it is written (hard rule 5).
// Never use console.log for request bodies, user objects or errors that may carry client data: use log.*.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|card|pan|cvv|cvc|iban|account_?number|bank|id_?number|passport|national|dob|date_?of_?birth|document|totp|otp|economic|address_line|file|content/i;
// Value patterns that are redacted wherever they appear, even inside free text.
const PAN = /\b(?:\d[ -]?){13,19}\b/g;                         // card numbers
const IBAN = /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g;              // IBANs
const BEARER = /Bearer\s+[A-Za-z0-9._-]+/gi;

export function redactString(s: string): string {
  return s.replace(BEARER, 'Bearer [REDACTED]').replace(IBAN, '[REDACTED-IBAN]').replace(PAN, (m) => {
    const digits = m.replace(/\D/g, '');
    return digits.length >= 13 ? '[REDACTED-PAN]' : m;
  });
}

/** Deep-redact any value: sensitive keys are masked, sensitive patterns are scrubbed from strings. */
export function redact(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Error) return { name: value.name, message: redactString(value.message), code: (value as any).code };
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[BINARY ${value.length} bytes]`;
  if (depth > 6) return '[…]';
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) && v != null && typeof v !== 'boolean' ? '[REDACTED]' : redact(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

let _file: string | null = null;
let _quiet = false;
export function initLogger(opts: { file?: string | null; quiet?: boolean }) {
  _file = opts.file ?? null; _quiet = !!opts.quiet;
  if (_file) mkdirSync(dirname(_file), { recursive: true });
}
export function logFilePath() { return _file; }

function write(level: string, msg: string, ctx?: unknown) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg: redactString(msg), ...(ctx !== undefined ? { ctx: redact(ctx) } : {}) });
  if (_file) { try { appendFileSync(_file, line + '\n'); } catch { /* disk problem must not break trading */ } }
  if (!_quiet || level === 'error') (level === 'error' ? process.stderr : process.stdout).write(line + '\n');
}

export const log = {
  info: (msg: string, ctx?: unknown) => write('info', msg, ctx),
  warn: (msg: string, ctx?: unknown) => write('warn', msg, ctx),
  error: (msg: string, ctx?: unknown) => write('error', msg, ctx),
  debug: (msg: string, ctx?: unknown) => { if (process.env.MM_DEBUG) write('debug', msg, ctx); },
};
