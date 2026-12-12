// core/crypto.ts — OWNER: Lead. Encryption at rest, password hashing, TOTP (authenticator app), ids.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

let _key: Buffer | null = null;

/**
 * Master key for field/file encryption (AES-256-GCM).
 * Production: set MM_MASTER_KEY (64 hex chars) from a KMS/secret manager.
 * Development: a key file is generated next to the database on first run.
 */
export function initCrypto(keyFilePath: string | null): void {
  const env = process.env.MM_MASTER_KEY;
  if (env && /^[0-9a-fA-F]{64}$/.test(env)) { _key = Buffer.from(env, 'hex'); return; }
  if (!keyFilePath) { _key = randomBytes(32); return; }               // tests / in-memory
  if (existsSync(keyFilePath)) { _key = Buffer.from(readFileSync(keyFilePath, 'utf8').trim(), 'hex'); return; }
  mkdirSync(dirname(keyFilePath), { recursive: true });
  _key = randomBytes(32);
  writeFileSync(keyFilePath, _key.toString('hex'), { mode: 0o600 });
}
function key(): Buffer { if (!_key) initCrypto(null); return _key!; }

/** Encrypt a string → "v1.<iv>.<tag>.<ciphertext>" (base64url). */
export function encrypt(plain: string): string {
  const b = encryptBytes(Buffer.from(plain, 'utf8'));
  return b.toString('latin1');
}
export function decrypt(token: string): string {
  return decryptBytes(Buffer.from(token, 'latin1')).toString('utf8');
}
/** Encrypt bytes (used for ID document files). Output is an ASCII envelope. */
export function encryptBytes(plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.from(`v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${ct.toString('base64url')}`, 'latin1');
}
export function decryptBytes(envelope: Buffer): Buffer {
  const [v, iv, tag, ct] = envelope.toString('latin1').split('.');
  if (v !== 'v1') throw new Error('unknown ciphertext version');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]);
}

export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

/** Random id with a prefix, e.g. id('U') → U_9f2c… */
export const id = (prefix: string, bytes = 9) => `${prefix}_${randomBytes(bytes).toString('base64url')}`;
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

// ── Passwords (scrypt) ──
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const h = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${h.toString('base64url')}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const h = scryptSync(password, Buffer.from(salt, 'base64url'), 32, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(hash, 'base64url');
  return h.length === want.length && timingSafeEqual(h, want);
}

// ── TOTP (RFC 6238, SHA-1, 6 digits, 30 s) — works with any authenticator app ──
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function totpNewSecret(): string {
  const raw = randomBytes(20); let bits = '', out = '';
  for (const b of raw) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}
function b32decode(s: string): Buffer {
  let bits = '';
  for (const ch of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(ch); if (v < 0) continue; bits += v.toString(2).padStart(5, '0'); }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
export function totpCode(secret: string, atMs = Date.now(), stepOffset = 0): string {
  const counter = Math.floor(atMs / 30000) + stepOffset;
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', b32decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}
/** Accepts the current step ±1 to allow for clock drift. */
export function totpVerify(secret: string, code: string, atMs = Date.now()): boolean {
  const c = String(code).trim();
  if (!/^\d{6}$/.test(c)) return false;
  return [-1, 0, 1].some((off) => timingSafeEqual(Buffer.from(totpCode(secret, atMs, off)), Buffer.from(c)));
}
export const totpUri = (secret: string, account: string, issuer = 'Mena Markets') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
