# Mena Markets — Compliance register

Owner: Agent 1 (lead architect and compliance). Status: **draft — nothing here is approved.**

This build does not state or imply that Mena Markets holds any licence. Every value in [SQUARE BRACKETS] is a
placeholder that the business owner must confirm with the regulator and legal counsel. Placeholders stay visible
in the product until they are filled in. All of them live in one file: `config/business.config.json`.

## 1. Placeholders the owner must fill in

### 1.1 Legal identity (shown in the footer of every page and on every client document — GEN-02)

| Placeholder | Config path | Owner |
|---|---|---|
| [MENA MARKETS LEGAL ENTITY NAME] | `legal.entityName` | Compliance |
| [REGULATOR NAME] | `legal.regulatorName` | Compliance |
| [LICENCE NUMBER] | `legal.licenceNumber` | Compliance |
| [ADDRESS] (registered office) | `legal.registeredOffice` | Compliance |
| [XX]% of retail accounts that lose money | `legal.retailLossPercent` (review every quarter) | Compliance / Risk |
| [PERMITTED COUNTRIES LIST] / [RESTRICTED COUNTRIES] | `legal.permittedCountries`, `legal.restrictedCountries` | Compliance |
| [APPLICABLE RULEBOOK] | `legal.applicableRulebook` | Compliance |
| [APPLICABLE DATA PROTECTION LAW], hosting region | `legal.dataProtectionLaw` | Compliance / Technology |
| [BANK(S)] holding client money | `legal.clientMoneyBanks` | Finance |
| [PSP NAME(S)], [LOCAL PAYMENT METHODS] | `legal.pspNames` | Finance |
| [LP NAME(S)] and execution model (A-book / B-book / hybrid) | `legal.lpNames`, `legal.executionModel` | Dealing / Compliance |
| [KYC VENDOR] | `legal.kycVendor` | Compliance |
| [FIU NAME] for suspicious activity reports | `legal.fiuName` | MLRO |
| Record retention [N] years | `legal.recordRetentionYears` | Compliance |
| [ISLAMIC ACCOUNT TERMS] (Sharia advisor) | `legal.islamicAccountTerms` | Compliance |
| Bonus / promotion policy [CONFIRM] | `legal.bonusPolicy` | Compliance |
| [SUPPORT HOURS] | `legal.supportHours` | Support |
| Website domain | `legal.websiteDomain` | Marketing |

### 1.2 Commercial and risk values (working defaults, shown in [brackets] until removed from `unconfirmed`)

| Item | Default | Config path |
|---|---|---|
| Standard: minimum deposit / spreads from / commission | [$100] / [1.2] pips / none | `accountTypes.standard.*` |
| Raw: minimum deposit / spreads from / commission | [$500] / [0.0] pips / [$3.50] per lot per side | `accountTypes.raw.*` |
| Islamic: admin fee, after how many nights | [none] | `accountTypes.islamic.*` |
| Demo: virtual balance / expiry | [$10,000] / [30] days inactive | `accountTypes.demo.*` |
| Max trading accounts per client | [5] | `accountTypes.maxAccountsPerClient` |
| Retail leverage caps | [1:30] major FX · [1:20] minor & exotic FX, gold · [1:10] silver, energies | `leverageCaps.retail` |
| Professional leverage caps | [1:200 / 1:100 / 1:50 …] | `leverageCaps.professional` |
| Margin call / stop-out level | [100]% / [50]% | `risk.marginCallLevelPct`, `risk.stopOutLevelPct` |
| Swap rollover time, triple-swap day | [21:00 UTC], [Wednesday] | `risk.rolloverTimeUtc`, `risk.tripleSwapWeekday` |
| Min / max lot per order | [0.01] / [50] | `risk.minLot`, `risk.maxLotPerOrder` |
| Test deposit allowed before approval | [$50] | `limits.preKycTestDepositMinor` |
| Enhanced due diligence threshold | [$10,000] | `limits.eddThresholdMinor` |
| Appropriateness pass mark and fail rule | [6/10], [demo only] | `appropriateness.*` |
| IB rebate per lot | FX [$X]=6.00 · bullion [$Y]=8.00 · energies [$Z]=5.00 · Raw [$R]=2.00 | `partners.ibRebatePerLotMinor` |
| Master IB share of sub-IB rebates | [20]% (two levels max) | `partners.masterSharePct` |
| Affiliate CPA and minimum first deposit | [$200] on first deposit ≥ [$250] | `partners.affiliateCpaMinor`, `partners.affiliateMinFirstDepositMinor` |
| Rebate anti-abuse minimum holding time | [60] s | `partners.antiAbuseMinHoldSeconds` |
| Partner minimum payout, payout frequency | [$50], [daily] | `limits.partnerMinPayoutMinor`, `partners.payoutFrequency` |
| Instrument list, contract sizes, spreads, swaps, hours | see file | `instruments`, `tradingHours` |

### 1.3 Decisions still open (from the BRD open-items tables)

Corporate/joint accounts in phase 1 · native apps vs responsive web · build vs white-label · energy price basis and rollover calendar ·
final minor/exotic list · whether IB client spreads may be marked up · whether partner payments must be disclosed to clients ·
licensing rules for IBs per country · research and calendar data provider · additional alert channels (email/SMS) · launch date.

## 2. Risk warnings and disclosures

| # | Text / rule | Where it appears | Source |
|---|---|---|---|
| RW-1 | Standard CFD risk warning with [XX]% (English + Arabic, from `riskWarning`) | Banner under the header on **every** page and app screen (visible without scrolling on a phone) **and** in the footer | Brief, GEN-03 |
| RW-2 | Legal entity, regulator, licence number, registered office | Footer of every page, every PDF receipt/statement | GEN-02 |
| RW-3 | Risk disclosure, client agreement, order execution policy, privacy policy, conflicts of interest policy, complaints procedure — versioned, with effective date | Legal documents page; accepted at sign-up with version + timestamp stored | KYC-07, WEB-06 |
| RW-4 | Appropriateness warning to clients who fail the test | Onboarding result screen + in-app alert; client stays on demo | KYC-05 |
| RW-5 | "Spreads may widen at market open, rollover and news" | Exotic and energy product pages, contract specs | PRD-05 |
| RW-6 | Swap-free terms and any admin fee | Islamic account page; accepted before an Islamic account opens | SRV-02, ACC-03 |
| RW-7 | One-click trading warning (opt-in) | MenaTrader settings | PLT-06 |
| RW-8 | Leverage explanation when a request exceeds the cap | Account opening / leverage change | ACC-05 |
| RW-9 | Risk warning on partner marketing material | Partner portal marketing library | PRT-04 |
| RW-10 | Demo accounts use virtual money | Demo account screens | ACC-04 |
| RW-11 | Marketing must be fair, clear and not misleading; "from" spreads and claims need compliance approval; no bonus unless permitted | Website content | WEB-07, BRD-01 §6 |

## 3. Rules that come from the regulator (to confirm against [APPLICABLE RULEBOOK])

| # | Rule | How the system enforces it | Hard rule |
|---|---|---|---|
| REG-1 | Operate only in permitted jurisdictions | Restricted countries cannot register (config list); explanatory message | — |
| REG-2 | KYC/CDD before activation; EDD above a threshold | ID + proof of address reviewed by compliance; `liveTradingAllowed` gate; EDD flag above `limits.eddThresholdMinor` | 1 |
| REG-3 | Sanctions / PEP screening at onboarding and ongoing | Screening status on the profile; a match blocks activation and alerts compliance (vendor = placeholder; simulated) | 1 |
| REG-4 | Appropriateness assessment for leveraged products | Scored test, answers and outcome stored; fail rule in config | 1 |
| REG-5 | Client categorisation (retail by default; professional on request with evidence and approval) | `client_profiles.category`; compliance queue; decision audited | 1 |
| REG-6 | Leverage limits by client category and instrument | `leverageCaps` in config; enforced on every order | 1 |
| REG-7 | Margin close-out rule | Stop-out at configured level, largest loss first | 4 |
| REG-8 | Negative balance protection for retail clients | Automatic reset to zero, booked and shown on the statement | 4 |
| REG-9 | Client money segregation and daily reconciliation | Separate ledger domain, nightly reconciliation with zero unexplained breaks | 2 |
| REG-10 | Withdrawals only to the original source or an account in the client's own name | Card refund up to the deposited amount first, then verified own-name bank account; third-party payouts blocked | 2 |
| REG-11 | Card data handled only by a PCI-DSS provider | Only token, brand, last 4 stored | 5 |
| REG-12 | Data protection: encryption at rest and in transit, need-to-know access | Encrypted fields/files, role-based access, access log | 5 |
| REG-13 | Record keeping and reconstruction of any trade | Orders, fills with prices, ticks, modifications, ledger, audit; export per client | 5 |
| REG-14 | Best execution; symmetric slippage; published execution policy | Market execution at the current price in both directions; fills store the feed price used | 3 |
| REG-15 | Introducers/IBs: due diligence, approved marketing, no commission from client money, disclosure where required | Partner KYC + approval before earning; commissions are a company expense; partners see pseudonymised data only | 2, 5 |
| REG-16 | Product governance and target market | Record to be produced by compliance (not software) | — |
| REG-17 | Two-factor login | Authenticator-app TOTP for clients, partners and staff | 5 |
| REG-18 | Every business parameter change recorded | `setConfig()` audit with who, when, old and new value | 5 |
| REG-19 | Accessibility WCAG 2.1 AA | Shared UI kit: landmarks, labels, focus, contrast, keyboard | — |

## 4. What is simulated in this build (must be replaced before go-live)

| Real dependency | In this build |
|---|---|
| Liquidity provider price feed | Price simulator behind the `PriceFeed` interface |
| Payment provider (cards) | Test-mode provider simulator; test cards only |
| Bank statements for reconciliation | Internal ledger proof (`verifyIntegrity`) only |
| KYC vendor with liveness check | Manual compliance review queue |
| Sanctions / PEP / adverse media lists | Simulated name screening |
| Economic calendar / research provider | Seeded sample content |
| Email / SMS / phone | Not built: no mail server — all alerts are in-app |

## 5. Lead review checklist (applied to every teammate's work before merge)

1. Can an unapproved client deposit above the test amount, trade live, or get leverage above the cap through this code? (Rule 1)
2. Does every money movement go through `post()` with a deterministic key? Any balance stored outside the ledger? Any UPDATE of money? (Rule 2)
3. Any `await` or network call between a check and its write on the order path? Is `clientOrderId` unique-checked? (Rule 3)
4. Does margin use live prices; is stop-out order largest-loss-first; can a retail balance stay negative? (Rule 4)
5. Any sensitive value stored in clear, logged, returned to the wrong role, or missing from the audit trail? (Rule 5)
6. Are placeholders still visible, the risk warning on every screen, English and Arabic both complete?
