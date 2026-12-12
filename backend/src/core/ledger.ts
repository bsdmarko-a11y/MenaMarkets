// core/ledger.ts — OWNER: Lead. The double-entry ledger kernel (hard rule 2).
//
//  • Every money movement is ONE call to post() with an idempotency key → booked exactly once.
//  • Entries and lines are append-only (DB triggers) and hash-chained (tamper evident).
//  • Three domains: 'client' (segregated client money), 'company' (firm money), 'demo' (virtual money).
//    An entry that crosses client↔company gets automatic settlement lines so that EACH domain balances
//    on its own: client money is never mixed with company money. Demo never mixes with anything.
//  • The only stored balance is ledger_balances, updated in the same transaction as the lines.
//
// Sign convention: line.amountMinor > 0 is a DEBIT, < 0 is a CREDIT; lines of an entry sum to 0 per currency.
// Natural balance: asset/expense = +sum, liability/revenue = −sum. balanceOf() returns the natural balance,
// so a client's wallet (a liability of the firm) reads as a positive number when the client has money.
import { all, get, run, tx, now } from './db.ts';
import { sha256 } from './crypto.ts';
import { bus } from './events.ts';
import { AppError } from './errors.ts';

export type Domain = 'client' | 'company' | 'demo';
export type AccountType = 'asset' | 'liability' | 'revenue' | 'expense';
export interface LedgerLine { account: string; amountMinor: number; }
export interface PostInput {
  idempotencyKey: string;
  kind: string;
  lines: LedgerLine[];
  refType?: string; refId?: string; memo?: string; createdBy?: string;
  /** Accounts whose natural balance must not end below zero (e.g. the wallet on a withdrawal). */
  noOverdraft?: string[];
}
export interface PostResult { entryId: number; duplicate: boolean; }

// ── Chart of accounts: the id encodes everything, accounts are created on first use ──
export const acct = {
  // client money domain
  wallet: (userId: string, ccy: string) => `client_wallet:${userId}:${ccy}`,          // liability
  trading: (accountId: string) => `client_trading:${accountId}`,                      // liability
  clientBank: (ccy: string) => `client_bank:${ccy}`,                                  // asset: segregated bank account
  pspClearing: (ccy: string) => `client_psp_clearing:${ccy}`,                         // asset: card money in transit at the PSP
  withdrawalsPayable: (ccy: string) => `client_withdrawals_payable:${ccy}`,           // liability: approved/held, not yet paid out
  clientSettlement: (ccy: string) => `client_settlement:${ccy}`,                      // asset: what the firm owes the client-money pool (auto)
  // company money domain
  companySettlement: (ccy: string) => `company_settlement:${ccy}`,                    // liability: mirror of the above (auto)
  companyBank: (ccy: string) => `company_bank:${ccy}`,                                // asset
  tradingPnl: (ccy: string) => `company_trading_pnl:${ccy}`,                          // revenue: counterparty to client P/L
  commissionRevenue: (ccy: string) => `company_commission_revenue:${ccy}`,            // revenue
  swapRevenue: (ccy: string) => `company_swap_revenue:${ccy}`,                        // revenue
  feeRevenue: (ccy: string) => `company_fee_revenue:${ccy}`,                          // revenue (e.g. Islamic admin fee)
  nbpExpense: (ccy: string) => `company_nbp_expense:${ccy}`,                          // expense: negative-balance resets
  ibExpense: (ccy: string) => `company_ib_expense:${ccy}`,                            // expense: partner commissions
  partnerPayable: (partnerId: string, ccy: string) => `company_partner_payable:${partnerId}:${ccy}`, // liability to the partner
  // demo domain (virtual money, can never reach real funds)
  demoTrading: (accountId: string) => `demo_trading:${accountId}`,                    // liability
  demoHouse: (ccy: string) => `demo_house:${ccy}`,                                    // asset
};

const TYPE_BY_PREFIX: Array<[string, Domain, AccountType]> = [
  ['client_wallet', 'client', 'liability'], ['client_trading', 'client', 'liability'],
  ['client_withdrawals_payable', 'client', 'liability'],
  ['client_bank', 'client', 'asset'], ['client_psp_clearing', 'client', 'asset'], ['client_settlement', 'client', 'asset'],
  ['company_settlement', 'company', 'liability'], ['company_partner_payable', 'company', 'liability'],
  ['company_bank', 'company', 'asset'],
  ['company_trading_pnl', 'company', 'revenue'], ['company_commission_revenue', 'company', 'revenue'],
  ['company_swap_revenue', 'company', 'revenue'], ['company_fee_revenue', 'company', 'revenue'],
  ['company_nbp_expense', 'company', 'expense'], ['company_ib_expense', 'company', 'expense'],
  ['demo_trading', 'demo', 'liability'], ['demo_house', 'demo', 'asset'],
];

interface AcctMeta { domain: Domain; type: AccountType; currency: string; }
const tradingCcy = new Map<string, string>();

/** Trading-account ledger ids do not carry the currency; the funding module registers it when it creates the account. */
export function registerTradingAccountCurrency(accountId: string, currency: string) { tradingCcy.set(accountId, currency); }
export function resetLedgerCaches() { tradingCcy.clear(); }

function describe(accountId: string): AcctMeta & { owner: string | null } {
  const parts = accountId.split(':');
  const hit = TYPE_BY_PREFIX.find(([p]) => p === parts[0]);
  if (!hit) throw new AppError(500, 'ledger.unknown_account', `Unknown ledger account ${accountId}`);
  const [, domain, type] = hit;
  let currency: string; let owner: string | null = null;
  if (parts[0] === 'client_trading' || parts[0] === 'demo_trading') {
    const c = tradingCcy.get(parts[1]) ?? get<{ currency: string }>('SELECT currency FROM trading_accounts WHERE id = ?', parts[1])?.currency;
    if (!c) throw new AppError(500, 'ledger.unknown_trading_account', `Trading account ${parts[1]} has no currency`);
    tradingCcy.set(parts[1], c); currency = c;
    owner = get<{ user_id: string }>('SELECT user_id FROM trading_accounts WHERE id = ?', parts[1])?.user_id ?? null;
  } else {
    currency = parts[parts.length - 1];
    if (parts[0] === 'client_wallet') owner = parts[1];
  }
  return { domain, type, currency, owner };
}

function ensureAccount(accountId: string): AcctMeta {
  // Existence is always checked in the DB (never trusted from memory): a rolled-back outer transaction
  // may have undone an earlier INSERT.
  const row = get<AcctMeta>('SELECT domain, type, currency FROM ledger_accounts WHERE id = ?', accountId);
  if (row) return row;
  const d = describe(accountId);
  run('INSERT INTO ledger_accounts (id, domain, type, currency, owner_user_id, created_at) VALUES (?,?,?,?,?,?)',
    accountId, d.domain, d.type, d.currency, d.owner, now());
  run('INSERT INTO ledger_balances (account_id, balance_minor, updated_at) VALUES (?, 0, ?)', accountId, now());
  return { domain: d.domain, type: d.type, currency: d.currency };
}

const natural = (type: AccountType, raw: number) => (type === 'asset' || type === 'expense' ? raw : -raw);

/** Natural balance in minor units (positive = the account holder has money). 0 for an account never used. */
export function balanceOf(accountId: string): number {
  const r = get<{ balance_minor: number; type: AccountType }>(
    'SELECT b.balance_minor, a.type FROM ledger_balances b JOIN ledger_accounts a ON a.id = b.account_id WHERE b.account_id = ?', accountId);
  return r ? natural(r.type, r.balance_minor) : 0;
}

function prevHash(): string {
  return get<{ hash: string }>('SELECT hash FROM ledger_entries ORDER BY id DESC LIMIT 1')?.hash ?? 'GENESIS';
}

/**
 * Book one balanced entry, exactly once.
 * If idempotencyKey was already booked, nothing is written and { duplicate: true } is returned with the original entry id.
 * Safe to call inside another tx(): it joins the caller's transaction.
 */
export function post(input: PostInput): PostResult {
  if (!input.idempotencyKey) throw new AppError(500, 'ledger.no_key', 'Ledger entries need an idempotency key');
  const existing = get<{ id: number }>('SELECT id FROM ledger_entries WHERE idempotency_key = ?', input.idempotencyKey);
  if (existing) return { entryId: existing.id, duplicate: true };

  const result = tx(() => {
    const lines = input.lines.filter((l) => l.amountMinor !== 0);
    if (lines.length < 2) throw new AppError(500, 'ledger.empty', 'A ledger entry needs at least two non-zero lines');
    const sumByCcy = new Map<string, number>();
    const sumByDomainCcy = new Map<string, number>();
    const metas: AcctMeta[] = [];
    for (const l of lines) {
      if (!Number.isSafeInteger(l.amountMinor)) throw new AppError(500, 'ledger.not_integer', 'Ledger amounts are integer minor units');
      const m = ensureAccount(l.account); metas.push(m);
      sumByCcy.set(m.currency, (sumByCcy.get(m.currency) ?? 0) + l.amountMinor);
      const k = `${m.domain}|${m.currency}`;
      sumByDomainCcy.set(k, (sumByDomainCcy.get(k) ?? 0) + l.amountMinor);
    }
    for (const [ccy, s] of sumByCcy) if (s !== 0) throw new AppError(500, 'ledger.unbalanced', `Entry does not balance in ${ccy} (off by ${s})`);

    // Segregation: make each domain balance on its own with automatic settlement lines.
    const extra: LedgerLine[] = [];
    for (const [k, s] of sumByDomainCcy) {
      if (s === 0) continue;
      const [domain, ccy] = k.split('|');
      if (domain === 'demo') throw new AppError(500, 'ledger.demo_mix', 'Demo money can never mix with real money');
      extra.push({ account: domain === 'client' ? acct.clientSettlement(ccy) : acct.companySettlement(ccy), amountMinor: -s });
    }
    for (const l of extra) { metas.push(ensureAccount(l.account)); lines.push(l); }

    const ts = now();
    const prev = prevHash();
    const hash = sha256(JSON.stringify([prev, input.idempotencyKey, input.kind, input.refType ?? null, input.refId ?? null, ts, lines.map((l) => [l.account, l.amountMinor])]));
    const entryId = Number(run(
      'INSERT INTO ledger_entries (idempotency_key, kind, ref_type, ref_id, memo, created_by, created_at, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?)',
      input.idempotencyKey, input.kind, input.refType ?? null, input.refId ?? null, input.memo ?? null, input.createdBy ?? null, ts, prev, hash).lastInsertRowid);
    lines.forEach((l, i) => {
      run('INSERT INTO ledger_lines (entry_id, account_id, amount_minor, currency) VALUES (?,?,?,?)', entryId, l.account, l.amountMinor, metas[i].currency);
      run('UPDATE ledger_balances SET balance_minor = balance_minor + ?, updated_at = ? WHERE account_id = ?', l.amountMinor, ts, l.account);
    });
    for (const a of input.noOverdraft ?? []) {
      if (balanceOf(a) < 0) throw new AppError(409, 'ledger.insufficient_funds', 'Insufficient funds');
    }
    return { entryId, hash, lines };
  });
  // NOTE: if post() is called inside a caller's tx() that later rolls back, this event has already fired.
  // Listeners must treat it as a hint and re-read balanceOf() rather than accumulate amounts.
  bus.emit('ledger.posted', { entryId: result.entryId, kind: input.kind, refType: input.refType ?? null, refId: input.refId ?? null,
    lines: result.lines.map((l) => ({ account: l.account, amountMinor: l.amountMinor })) });
  return { entryId: result.entryId, duplicate: false };
}

/** Lines for one account, newest first (statements, receipts). amount is returned in NATURAL sign (+ = balance went up). */
export function history(accountId: string, opts: { fromTs?: number; toTs?: number; limit?: number } = {}) {
  const type = (get<{ type: AccountType }>('SELECT type FROM ledger_accounts WHERE id = ?', accountId))?.type;
  if (!type) return [];
  const rows = all<{ id: number; entry_id: number; amount_minor: number; currency: string; kind: string; ref_type: string | null; ref_id: string | null; memo: string | null; created_at: number }>(
    `SELECT l.id, l.entry_id, l.amount_minor, l.currency, e.kind, e.ref_type, e.ref_id, e.memo, e.created_at
       FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
      WHERE l.account_id = ? AND e.created_at >= ? AND e.created_at <= ?
      ORDER BY l.id DESC LIMIT ?`, accountId, opts.fromTs ?? 0, opts.toTs ?? Number.MAX_SAFE_INTEGER, opts.limit ?? 1000);
  return rows.map((r) => ({ lineId: r.id, entryId: r.entry_id, amountMinor: natural(type, r.amount_minor), currency: r.currency,
    kind: r.kind, refType: r.ref_type, refId: r.ref_id, memo: r.memo, ts: r.created_at }));
}

export interface IntegrityReport {
  ok: boolean;
  entries: number;
  problems: string[];
  /** per currency: client liabilities (what we owe clients) vs client assets (segregated money backing it) */
  segregation: Array<{ currency: string; clientLiabilitiesMinor: number; clientAssetsMinor: number; differenceMinor: number }>;
}

/**
 * Full proof used by the nightly reconciliation and by QA:
 *  1. every entry sums to zero per currency
 *  2. every domain sums to zero per currency (client money never mixed with company money)
 *  3. the stored balances equal the sum of the lines, to the cent
 *  4. the hash chain is intact (no past entry was changed)
 *  5. client liabilities are fully backed by client assets
 */
export function verifyIntegrity(): IntegrityReport {
  const problems: string[] = [];
  for (const r of all<{ entry_id: number; currency: string; s: number }>('SELECT entry_id, currency, SUM(amount_minor) s FROM ledger_lines GROUP BY entry_id, currency HAVING s <> 0'))
    problems.push(`entry ${r.entry_id} unbalanced in ${r.currency} by ${r.s}`);
  for (const r of all<{ domain: string; currency: string; s: number }>(
    'SELECT a.domain, l.currency, SUM(l.amount_minor) s FROM ledger_lines l JOIN ledger_accounts a ON a.id = l.account_id GROUP BY a.domain, l.currency HAVING s <> 0'))
    problems.push(`domain ${r.domain} unbalanced in ${r.currency} by ${r.s}`);
  for (const r of all<{ id: string; stored: number; computed: number }>(
    `SELECT a.id, COALESCE(b.balance_minor, 0) stored, COALESCE((SELECT SUM(amount_minor) FROM ledger_lines WHERE account_id = a.id), 0) computed
       FROM ledger_accounts a LEFT JOIN ledger_balances b ON b.account_id = a.id WHERE stored <> computed`))
    problems.push(`balance mismatch on ${r.id}: stored ${r.stored}, ledger ${r.computed}`);

  let prev = 'GENESIS'; let entries = 0;
  const lineStmt = 'SELECT account_id, amount_minor FROM ledger_lines WHERE entry_id = ? ORDER BY id';
  for (const e of all<any>('SELECT * FROM ledger_entries ORDER BY id')) {
    entries++;
    const lines = all<{ account_id: string; amount_minor: number }>(lineStmt, e.id).map((l) => [l.account_id, l.amount_minor]);
    const h = sha256(JSON.stringify([prev, e.idempotency_key, e.kind, e.ref_type, e.ref_id, e.created_at, lines]));
    if (e.prev_hash !== prev || e.hash !== h) { problems.push(`hash chain broken at entry ${e.id}`); break; }
    prev = e.hash;
  }

  const seg = all<{ currency: string; type: AccountType; s: number }>(
    `SELECT a.currency, a.type, SUM(b.balance_minor) s FROM ledger_accounts a JOIN ledger_balances b ON b.account_id = a.id
      WHERE a.domain = 'client' GROUP BY a.currency, a.type`);
  const byCcy = new Map<string, { l: number; a: number }>();
  for (const r of seg) {
    const x = byCcy.get(r.currency) ?? { l: 0, a: 0 };
    if (r.type === 'liability') x.l += -r.s; else if (r.type === 'asset') x.a += r.s;
    byCcy.set(r.currency, x);
  }
  const segregation = [...byCcy].map(([currency, x]) => ({ currency, clientLiabilitiesMinor: x.l, clientAssetsMinor: x.a, differenceMinor: x.a - x.l }));
  for (const s of segregation) if (s.differenceMinor !== 0) problems.push(`client money not fully backed in ${s.currency}: off by ${s.differenceMinor}`);
  return { ok: problems.length === 0, entries, problems, segregation };
}
