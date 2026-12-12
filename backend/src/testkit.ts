// testkit.ts — OWNER: Lead. Helpers for module tests. Boot ONLY your module on an in-memory database and use
// fakes for the others, so every agent can test in parallel without waiting for anyone:
//
//   const t = await testBoot({ modules: ['funding'], fakes: { identity: fakeIdentity([{ id: 'U1', live: true }]), trading: fakeTrading() } });
//   const res = await t.app.inject({ method: 'POST', url: '/api/funding/deposits', headers: auth('U1'), payload: {...} });
//   await t.stop();
//
// The fake identity accepts the bearer token "test:<userId>".
import { boot, type Booted, type ModuleName } from './core/boot.ts';
import { get, all } from './core/db.ts';
import { balanceOf, acct } from './core/ledger.ts';
import type { AuthUser, ClientStatus, FundingService, IdentityService, PartnersService, Role, Services, TradingService, TradingAccountInfo } from './core/contracts.ts';

export interface FakeUser { id: string; role?: Role; live?: boolean; category?: 'retail' | 'professional'; fullName?: string; country?: string; partnerId?: string | null; email?: string; }

export function fakeIdentity(users: FakeUser[]): IdentityService & { users: Map<string, FakeUser>; accessLog: Array<{ actor: string; client: string; what: string }> } {
  const map = new Map(users.map((u) => [u.id, u]));
  const accessLog: Array<{ actor: string; client: string; what: string }> = [];
  let n = 0;
  return {
    users: map, accessLog,
    verifySession(token) {
      const m = /^test:(.+)$/.exec(token); const u = m && map.get(m[1]);
      return u ? { id: u.id, role: u.role ?? 'client', email: u.email ?? `${u.id.toLowerCase()}@example.test`, lang: 'en' } : null;
    },
    getClientStatus(userId): ClientStatus | null {
      const u = map.get(userId); if (!u || (u.role ?? 'client') !== 'client') return null;
      const live = u.live ?? false;
      return { userId, clientNo: 100000 + [...map.keys()].indexOf(userId), fullName: u.fullName ?? `Client ${userId}`, country: u.country ?? 'AE', category: u.category ?? 'retail',
        kycStatus: live ? 'approved' : 'pending', appropriateness: live ? 'passed' : 'not_taken', screening: 'clear', liveTradingAllowed: live,
        referredByPartnerId: u.partnerId ?? null, createdAt: 0 };
    },
    recordDataAccess(actor, clientUserId, what) { accessLog.push({ actor: actor.id, client: clientUserId, what }); },
    maskedClientLabel(userId) { return `Client #${100000 + [...map.keys()].indexOf(userId)}`; },
    createUser(input) { const id = `UX${++n}`; map.set(id, { id, role: input.role, fullName: input.fullName, country: input.country, email: input.email }); return { userId: id }; },
    openReview(userId, type) { return { reviewId: `R_${type}_${userId}` }; },
  };
}

/** Reads the real trading_accounts table (insert rows yourself, or load the funding module instead). */
export function fakeFunding(): FundingService {
  const shape = (r: any): TradingAccountInfo => ({ id: r.id, userId: r.user_id, type: r.type, islamic: !!r.islamic, isDemo: !!r.is_demo, currency: r.currency, leverage: r.leverage, status: r.status });
  return {
    getTradingAccount(id) { const r = get('SELECT * FROM trading_accounts WHERE id = ?', id); return r ? shape(r) : null; },
    listTradingAccounts(userId) { return all('SELECT * FROM trading_accounts WHERE user_id = ?', userId).map(shape); },
    ledgerAccountFor(id) { const r = get<{ is_demo: number }>('SELECT is_demo FROM trading_accounts WHERE id = ?', id); return r?.is_demo ? acct.demoTrading(id) : acct.trading(id); },
    depositTotals(userId) { return all<any>("SELECT currency, SUM(amount_minor) totalMinor, COUNT(*) count FROM deposits WHERE user_id = ? AND status = 'completed' GROUP BY currency", userId); },
  };
}

/** No open positions: equity = balance, everything is withdrawable. Override fields to simulate margin use. */
export function fakeTrading(over: Partial<TradingService> = {}): TradingService {
  const ledgerId = (id: string) => (get<{ is_demo: number }>('SELECT is_demo FROM trading_accounts WHERE id = ?', id)?.is_demo ? acct.demoTrading(id) : acct.trading(id));
  return {
    accountSummary(accountId) {
      const bal = balanceOf(ledgerId(accountId));
      const ccy = get<{ currency: string }>('SELECT currency FROM trading_accounts WHERE id = ?', accountId)?.currency ?? 'USD';
      return { accountId, currency: ccy, balanceMinor: bal, floatingPnlMinor: 0, equityMinor: bal, marginMinor: 0, freeMarginMinor: bal, marginLevelPct: null, openPositions: 0 };
    },
    canWithdraw(accountId, amountMinor) { const bal = balanceOf(ledgerId(accountId)); return { ok: amountMinor <= bal, freeMarginMinor: bal }; },
    closeAllPositions() { return { closed: 0 }; },
    refreshAccount() { /* nothing */ },
    ...over,
  };
}

export function fakePartners(codes: Record<string, string> = {}): PartnersService {
  return {
    resolveReferralCode(code) { return codes[code] ? { partnerId: codes[code] } : null; },
    partnerForUser() { return null; },
  };
}

export const auth = (userId: string) => ({ authorization: `Bearer test:${userId}` });
export const staff = (id: string, role: Role): FakeUser => ({ id, role });

export async function testBoot(opts: { modules: ModuleName[]; fakes?: Partial<Services> }): Promise<Booted> {
  return boot({ dbPath: ':memory:', modules: opts.modules, fakes: opts.fakes, startJobs: false, quietLogs: true });
}
export type { AuthUser };
