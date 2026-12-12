// core/config.ts — OWNER: Lead. One source of business parameters for the platform, website and back office (GEN-06).
// config/business.config.json is the base; staff edits are stored as audited overrides in config_overrides.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { all, run, now, tx } from './db.ts';
import { audit } from './audit.ts';
import { bus } from './events.ts';
import { AppError } from './errors.ts';
import type { AuthUser } from './contracts.ts';

const here = dirname(fileURLToPath(import.meta.url));
export const CONFIG_FILE = join(here, '..', '..', '..', 'config', 'business.config.json');

export type InstrumentClass = 'fx_major' | 'fx_minor' | 'fx_exotic' | 'gold' | 'silver' | 'energy';
export interface InstrumentSpec {
  name: string; class: InstrumentClass; base: string; quote: string; contractSize: number; digits: number; pipSize: number;
  rawSpreadPips: number; standardMarkupPips: number; swapLongPips: number; swapShortPips: number; hours: 'fx' | 'bullion' | 'energy'; refPrice: number;
}
export interface BusinessConfig {
  legal: Record<string, any>;
  riskWarning: { en: string; ar: string };
  currencies: string[];
  fixedRates: Record<string, number>;
  accountTypes: {
    standard: { minDepositMinor: number; spreadFromPips: number; commissionPerLotPerSideMinor: number; swap: boolean; currencies: string[] };
    raw: { minDepositMinor: number; spreadFromPips: number; commissionPerLotPerSideMinor: number; swap: boolean; currencies: string[] };
    islamic: { baseTypes: string[]; swap: boolean; adminFeePerLotPerNightMinor: number; adminFeeAfterNights: number };
    demo: { virtualBalanceMinor: number; currency: string; expireAfterInactiveDays: number };
    maxAccountsPerClient: number;
  };
  leverageCaps: Record<'retail' | 'professional', Record<InstrumentClass, number>>;
  risk: { marginCallLevelPct: number; stopOutLevelPct: number; negativeBalanceProtection: { retail: boolean; professional: boolean };
    rolloverTimeUtc: string; tripleSwapWeekday: number; minLot: number; maxLotPerOrder: number; newsSpreadMultiplier: number };
  limits: { preKycTestDepositMinor: number; minWithdrawalMinor: number; partnerMinPayoutMinor: number; eddThresholdMinor: number;
    loginAttemptsPer15Min: number; signupAttemptsPerHourPerIp: number };
  appropriateness: { passScore: number; maxScore: number; failRule: 'demo_only' | 'allowed_with_warning' };
  partners: { ibRebatePerLotMinor: Record<'standard' | 'raw', Record<'fx' | 'bullion' | 'energy', number>>; masterSharePct: number; maxLevels: number;
    affiliateCpaMinor: number; affiliateMinFirstDepositMinor: number; antiAbuseMinHoldSeconds: number; payoutFrequency: string; commissionCurrency: string };
  instruments: Record<string, InstrumentSpec>;
  tradingHours: Record<string, any>;
  unconfirmed: string[];
}

let base: any = null;
let merged: any = null;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function getPath(obj: any, path: string): any { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
function setPath(obj: any, path: string, value: any): void {
  const keys = path.split('.'); const last = keys.pop()!;
  let o = obj;
  for (const k of keys) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
  o[last] = value;
}

/** Load the file and apply stored overrides. Call after initDb(). */
export function initConfig(file = CONFIG_FILE): void {
  base = JSON.parse(readFileSync(file, 'utf8'));
  rebuild();
}
function rebuild() {
  merged = clone(base);
  for (const o of all<{ path: string; value_json: string }>('SELECT path, value_json FROM config_overrides')) setPath(merged, o.path, JSON.parse(o.value_json));
}

/** The live configuration. Read it every time you need a value (do not cache across requests). */
export function cfg(): BusinessConfig {
  if (!merged) throw new Error('Config not initialised');
  return merged as BusinessConfig;
}

// Staff may edit only these sections, and only these roles may edit them.
const EDITABLE: Array<{ prefix: string; roles: string[] }> = [
  { prefix: 'instruments.', roles: ['dealer', 'admin'] },
  { prefix: 'accountTypes.', roles: ['dealer', 'compliance', 'admin'] },
  { prefix: 'leverageCaps.', roles: ['compliance', 'admin'] },
  { prefix: 'risk.', roles: ['dealer', 'compliance', 'admin'] },
  { prefix: 'tradingHours.', roles: ['dealer', 'admin'] },
  { prefix: 'limits.', roles: ['compliance', 'admin'] },
  { prefix: 'appropriateness.', roles: ['compliance', 'admin'] },
  { prefix: 'partners.', roles: ['finance', 'admin'] },
  { prefix: 'legal.', roles: ['compliance', 'admin'] },
  { prefix: 'unconfirmed', roles: ['compliance', 'admin'] },
];

/** Change one value. Records who changed what, when, old and new values (GEN-06) and notifies listeners. */
export function setConfig(path: string, value: unknown, actor: AuthUser): void {
  const rule = EDITABLE.find((r) => path === r.prefix || path.startsWith(r.prefix));
  if (!rule) throw new AppError(400, 'config.not_editable', `${path} cannot be edited`);
  if (!rule.roles.includes(actor.role)) throw new AppError(403, 'config.forbidden', 'Your role cannot change this setting');
  const oldValue = getPath(merged, path);
  if (oldValue === undefined) throw new AppError(400, 'config.unknown_path', `${path} does not exist`);
  if (typeof oldValue !== typeof value || Array.isArray(oldValue) !== Array.isArray(value))
    throw new AppError(400, 'config.wrong_type', `${path} must be of type ${Array.isArray(oldValue) ? 'array' : typeof oldValue}`);
  if (typeof value === 'number' && !Number.isFinite(value)) throw new AppError(400, 'config.wrong_type', 'Not a number');
  tx(() => {
    run(`INSERT INTO config_overrides (path, value_json, updated_by, updated_at) VALUES (?,?,?,?)
         ON CONFLICT(path) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      path, JSON.stringify(value), actor.id, now());
    audit({ actor, action: 'config.changed', entity: 'config', entityId: path, details: { path, oldValue, newValue: value } });
  });
  rebuild();
  bus.emit('config.changed', { path, oldValue, newValue: value, actorId: actor.id });
}

export const isUnconfirmed = (path: string) => cfg().unconfirmed.some((u) => path === u || path.startsWith(u + '.'));

/** Safe subset served to the public website and the apps (no secrets live in config, but keep it explicit). */
export function publicConfig() {
  const c = cfg();
  return { legal: c.legal, riskWarning: c.riskWarning, currencies: c.currencies, accountTypes: c.accountTypes, leverageCaps: c.leverageCaps,
    risk: c.risk, limits: c.limits, appropriateness: { passScore: c.appropriateness.passScore, maxScore: c.appropriateness.maxScore, failRule: c.appropriateness.failRule },
    partners: c.partners, instruments: c.instruments, tradingHours: c.tradingHours, unconfirmed: c.unconfirmed };
}

// ── helpers shared by several modules ──
export type RebateGroup = 'fx' | 'bullion' | 'energy';
export const assetGroup = (cls: InstrumentClass): RebateGroup => (cls === 'gold' || cls === 'silver' ? 'bullion' : cls === 'energy' ? 'energy' : 'fx');
/** Highest leverage allowed for this client category on this instrument class (hard rule 1). */
export const leverageCap = (category: 'retail' | 'professional', cls: InstrumentClass): number => cfg().leverageCaps[category][cls];
/** Highest cap across all classes: the most a client of this category may select on an account. */
export const maxSelectableLeverage = (category: 'retail' | 'professional'): number => Math.max(...Object.values(cfg().leverageCaps[category]));
