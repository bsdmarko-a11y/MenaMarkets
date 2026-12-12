// core/contracts.ts — OWNER: Lead. The ONLY way modules call each other: through these interfaces, via `services`
// (core/registry.ts). A module never imports another module's files. Everything is synchronous.

export type Role = 'client' | 'ib_partner' | 'support' | 'dealer' | 'compliance' | 'finance' | 'admin';
export const STAFF_ROLES: Role[] = ['support', 'dealer', 'compliance', 'finance', 'admin'];
export type ClientCategory = 'retail' | 'professional';
export type Lang = 'en' | 'ar';

export interface AuthUser { id: string; role: Role; email: string; lang: Lang; }

export interface ClientStatus {
  userId: string;
  clientNo: number | null;
  fullName: string;
  country: string;
  category: ClientCategory;
  kycStatus: 'not_started' | 'pending' | 'approved' | 'rejected';
  appropriateness: 'not_taken' | 'passed' | 'failed';
  screening: 'clear' | 'match' | 'pending';
  /**
   * HARD RULE 1 — the single gate. true only when: ID + address approved (kycStatus='approved'), screening clear,
   * and the appropriateness test is passed (or config appropriateness.failRule = 'allowed_with_warning').
   * Funding uses it to cap deposits at the test amount; trading uses it to block live orders.
   */
  liveTradingAllowed: boolean;
  referredByPartnerId: string | null;
  createdAt: number;
}

// ───────── Agent 5: identity ─────────
export interface IdentityService {
  /** Bearer token → user, or null if missing/expired/2FA not completed. */
  verifySession(token: string): AuthUser | null;
  getClientStatus(userId: string): ClientStatus | null;
  /** Record that a staff member looked at a client's data (hard rule 5). Call from every staff read of client data. */
  recordDataAccess(actor: AuthUser, clientUserId: string, what: string): void;
  /** Pseudonymised label for partner screens: never the real name, documents or bank data (PTL-02). e.g. "Client #100123 (AE)". */
  maskedClientLabel(userId: string): string;
  /** Create a login for a partner (role ib_partner) or staff member. Throws AppError on duplicate email / weak password. */
  createUser(input: { email: string; password: string; role: Role; fullName: string; country: string; lang?: Lang; mobile?: string }): { userId: string };
  /** Put something in the compliance queue. Decision arrives as bus event 'review.decided'. */
  openReview(userId: string, type: 'kyc' | 'professional' | 'partner'): { reviewId: string };
}

// ───────── Agent 4: accounts & funding ─────────
export interface TradingAccountInfo {
  id: string; userId: string; type: 'standard' | 'raw' | 'demo'; islamic: boolean; isDemo: boolean;
  currency: string; leverage: number; status: 'active' | 'disabled' | 'closed';
}
export interface FundingService {
  getTradingAccount(accountId: string): TradingAccountInfo | null;
  listTradingAccounts(userId: string): TradingAccountInfo[];
  /** Ledger account id holding this trading account's balance (client_trading:… or demo_trading:…). */
  ledgerAccountFor(accountId: string): string;
  /** Total completed real deposits of a client, in minor units per currency (partner portal, dashboards). */
  depositTotals(userId: string): Array<{ currency: string; totalMinor: number; count: number }>;
}

// ───────── Agent 3: trading engine ─────────
export interface AccountSummary {
  accountId: string; currency: string;
  balanceMinor: number;        // ledger balance
  floatingPnlMinor: number;    // open positions, incl. accrued swap, in account currency
  equityMinor: number;         // balance + floating
  marginMinor: number;         // used margin
  freeMarginMinor: number;     // equity − margin
  marginLevelPct: number | null; // equity / margin × 100; null when no margin is used
  openPositions: number;
}
export interface TradingService {
  accountSummary(accountId: string): AccountSummary;
  /**
   * Would taking amountMinor out of this trading account leave open positions below margin requirements?
   * Funding MUST call this before any transfer out of a trading account (FND-05).
   */
  canWithdraw(accountId: string, amountMinor: number): { ok: boolean; freeMarginMinor: number; reason?: string };
  /** Close every open position on an account at the current price (demo reset, account closure, admin action). */
  closeAllPositions(accountId: string, reason: 'admin' | 'client', actor: AuthUser | null): { closed: number };
  /** Tell the engine a balance changed outside trading (deposit/transfer) so it refreshes margin for that account. */
  refreshAccount(accountId: string): void;
}

// ───────── Agent 6: partners ─────────
export interface PartnersService {
  /** Referral code → approved partner, or null. Identity calls this at sign-up and stores the partner on the client for good. */
  resolveReferralCode(code: string): { partnerId: string } | null;
  partnerForUser(userId: string): { partnerId: string; status: string; type: 'ib' | 'affiliate' } | null;
}

export interface Services {
  identity: IdentityService;
  funding: FundingService;
  trading: TradingService;
  partners: PartnersService;
}
