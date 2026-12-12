# Mena Markets — Architecture

Owner: Agent 1 (lead architect and compliance). Read this fully before writing code.
Source requirements: `docs/brd/MM-BRD-00…05.txt` (text copies of the six BRDs) and the team brief.
Companion: `COMPLIANCE.md` (placeholders, risk warnings, regulator-driven rules).

## 1. What we are building

An online FX/CFD broker: public website → sign-up → KYC + appropriateness test → wallet funding → trading on
**MenaTrader** (one platform, web + mobile web) → in-app alerts; an IB/affiliate partner program; a staff back office.
English and Arabic (right-to-left) on every screen. Eight main screens: markets & watchlist, order ticket,
account types & sign-up, wallet, alerts panel, back-office dashboard, IB partner portal, hard-rules test report.

## 2. Tech stack (chosen by the lead)

| Need in the brief | Choice | Why / how it scales later |
|---|---|---|
| Web front end | React 18 + Vite + TypeScript, React Router, `lightweight-charts` | One SPA, lazy-loaded areas, shared design kit in `frontend/src/shared` |
| Backend API | Node.js 26 + TypeScript (run directly, no build step) + Fastify 5 | Modular monolith: one process, five modules behind interfaces |
| Database | SQLite via built-in `node:sqlite` (WAL), accessed only through `core/db.ts` | Schema is plain SQL in `backend/src/db/schema`; swap `core/db.ts` for Postgres |
| Fast in-memory price cache | `core/priceCache.ts` (process-local Map + tick listeners) | Same interface over Redis when scaled to several nodes |
| Live push channel | WebSocket at `/ws` (`core/hub.ts`), messages serialised once per broadcast | Put a pub/sub (Redis/NATS) behind `hub.toChannel` to fan out across nodes |
| Background jobs with retries | `core/jobs.ts`: durable `jobs` table, exponential backoff, daily schedules | Same contract on BullMQ/Temporal later |
| Alerts | In-app only (`core/notifications.ts` → DB + WebSocket). **No mail server, no SMS** | — |
| Two-step login | TOTP authenticator app (`core/crypto.ts`), no email/SMS | — |
| PDF | `pdfkit` | — |
| Tests | `node --test` (unit/integration), QA harness in `qa/`, browser journeys with `playwright-core` driving installed Chrome/Edge | — |

Docker is not required: `npm start` runs everything (API, WebSocket, engine, jobs, built web app) on `http://127.0.0.1:4000`.
Why a single process: Node is single-threaded and `node:sqlite` is synchronous, so every order, ledger posting and
stop-out is one atomic, serialised step. That is what makes "never filled twice" and "booked exactly once" simple to
prove. Measured headroom: ~3 million SQLite inserts/second in a transaction, so 500 orders/second uses a small share of one core.

## 3. Repository layout and file ownership

**Rule: you only create or edit files inside the folders you own.** Need something from another owner → ask the lead in your final report.

```
config/business.config.json      Lead      THE single config file (all business values + placeholders)
ARCHITECTURE.md  COMPLIANCE.md   Lead
backend/src/core/                Lead      db, ledger, audit, logger, crypto, config, events, hub, notifications, jobs, http, contracts, registry, boot
backend/src/testkit.ts           Lead      testBoot() + fake services for module tests
backend/src/main.ts              Lead
backend/src/db/schema/00_core.sql       Lead
backend/src/db/schema/10_identity.sql   Agent 5      backend/src/modules/identity/    Agent 5
backend/src/db/schema/20_funding.sql    Agent 4      backend/src/modules/funding/     Agent 4
backend/src/db/schema/30_trading.sql    Agent 3      backend/src/modules/trading/     Agent 3
backend/src/db/schema/40_partners.sql   Agent 6      backend/src/modules/partners/    Agent 6
backend/src/db/schema/50_backoffice.sql Agent 7      backend/src/modules/backoffice/  Agent 7
docs/api/<module>.md             the module owner (exact endpoints + JSON shapes; the UI agents build from these)
frontend/src/shared/             Lead      styles.css, i18n, api, live, auth, config, ui   (shared/notifications/ → Agent 2)
frontend/src/site/               Agent 2   public website
frontend/src/portal/             Agent 2   login, sign-up, onboarding, client portal, wallet, support chat
frontend/src/trader/             Agent 2   MenaTrader
frontend/src/partner/            Agent 6   partner sign-up + IB portal
frontend/src/backoffice/         Agent 7   staff dashboard
frontend/src/report/             Agent 8   hard-rules test report page
qa/                              Agent 8   tests, load tools, demo script, qa/report/latest.json
```

Schema files: the baseline tables are already written. The owner may **add** tables, columns and indexes in their own
file; existing column names are a contract because the back office reads them. Any module may **read** another module's
tables with SQL for reports and dashboards. **Writes go only through the owning module.**

## 4. Runtime shape

```
Browser (React SPA) ── HTTPS /api/* ──► Fastify ─► module routes ─► services ─► core (db, ledger, audit, notify)
        └────────────── WebSocket /ws ─► hub ◄──── priceCache ticks, notifications, dealing/back-office pushes
Price feed (simulator behind PriceFeed interface) ─► trading engine ─► priceCache.set() ─► hub 'prices' (batched)
jobs: swap rollover · nightly reconciliation · payment retries · commission catch-up · demo expiry
```

Module = `backend/src/modules/<name>/index.ts` exporting `default: Module` (`core/boot.ts`):
`register(app)` adds routes, calls `provide('<service>', impl)`, subscribes to `bus` events, registers job handlers;
`start()` runs after all modules registered (seed data, timers, feed); `stop()` clears timers.

Modules never import each other. They talk through:
1. **Services** (`core/contracts.ts`, read `services.x` at call time): `identity`, `funding`, `trading`, `partners`.
2. **Events** (`core/events.ts`, synchronous): `client.registered`, `client.status_changed`, `review.decided`,
   `account.created`, `account.updated`, `deposit.completed`, `withdrawal.updated`, `position.opened`,
   `position.closed`, `margin.call`, `margin.stop_out`, `margin.nbp_reset`, `commission.booked`, `ledger.posted`, `config.changed`.
3. **The ledger** (`core/ledger.ts`) for every money movement.

## 5. Data model

Full DDL: `backend/src/db/schema/*.sql`. Conventions: money = INTEGER minor units; time = INTEGER epoch ms UTC;
volume = centi-lots (`volume_cl`, 1 = 0.01 lot); ids = TEXT.

- **Core**: `ledger_accounts`, `ledger_entries` (unique `idempotency_key`, hash chain), `ledger_lines`, `ledger_balances`,
  `audit_log` (append-only, hash chain), `notifications`, `jobs`, `config_overrides`, `idempotency_keys`.
- **Identity**: `users`, `client_profiles`, `sessions`, `kyc_documents`, `kyc_reviews`, `appropriateness_attempts`,
  `legal_documents`, `legal_acceptances`, `data_access_log`.
- **Funding**: `trading_accounts`, `deposits`, `withdrawals`, `bank_accounts`, `transfers`, `reconciliation_runs`.
- **Trading**: `orders`, `positions`, `fills`, `order_events`, `price_ticks`, `candles`, `margin_events`, `swap_charges`, `instrument_state`.
- **Partners**: `partners`, `referrals`, `commissions`, `partner_payouts`.
- **Back office**: `chat_threads`, `chat_messages`.

Instruments and contract specs are not a table: they live in `config.instruments` (one source for platform, website and back office, PRD-02).

### Ledger chart of accounts (`acct.*` in `core/ledger.ts`)

| Domain | Account | Type | Meaning |
|---|---|---|---|
| client | `client_wallet:{user}:{ccy}` | liability | Client wallet |
| client | `client_trading:{account}` | liability | Live trading account balance |
| client | `client_withdrawals_payable:{ccy}` | liability | Withdrawals held for approval / not yet paid |
| client | `client_bank:{ccy}` | asset | Segregated client-money bank account |
| client | `client_psp_clearing:{ccy}` | asset | Card money in transit at the payment provider |
| client | `client_settlement:{ccy}` | asset | What the firm owes the client-money pool (automatic) |
| company | `company_settlement:{ccy}` | liability | Mirror of the above (automatic) |
| company | `company_trading_pnl:{ccy}` | revenue | Counterparty to client profit/loss |
| company | `company_commission_revenue`, `company_swap_revenue`, `company_fee_revenue` | revenue | Raw commission, swaps, Islamic admin fee |
| company | `company_nbp_expense:{ccy}` | expense | Negative-balance-protection resets |
| company | `company_ib_expense:{ccy}` | expense | Partner commissions |
| company | `company_partner_payable:{partner}:{ccy}` | liability | Commission owed to a partner (not client money) |
| company | `company_bank:{ccy}` | asset | Firm's own bank |
| demo | `demo_trading:{account}`, `demo_house:{ccy}` | liability / asset | Virtual money; can never mix with real money |

Standard postings (debit +, credit −; `post()` adds the settlement lines automatically when an entry crosses client↔company):

| Event | Debit | Credit | Idempotency key |
|---|---|---|---|
| Card deposit completed | `client_psp_clearing` | `client_wallet` | `deposit:{depositId}` |
| Wire deposit confirmed | `client_bank` | `client_wallet` | `deposit:{depositId}` |
| Wallet → trading account | `client_wallet` | `client_trading` | `transfer:{transferId}` |
| Withdrawal requested (hold) | `client_wallet` | `client_withdrawals_payable` | `withdrawal:{id}:hold` |
| Withdrawal paid | `client_withdrawals_payable` | `client_psp_clearing` or `client_bank` | `withdrawal:{id}:paid` |
| Withdrawal rejected (release) | `client_withdrawals_payable` | `client_wallet` | `withdrawal:{id}:release` |
| Client trade loss | `client_trading` | `company_trading_pnl` | `pnl:{fillId}` |
| Client trade profit | `company_trading_pnl` | `client_trading` | `pnl:{fillId}` |
| Raw commission | `client_trading` | `company_commission_revenue` | `comm:{fillId}` |
| Swap charged / paid | `client_trading` ↔ `company_swap_revenue` | | `swap:{positionId}:{date}` |
| Negative balance reset | `company_nbp_expense` | `client_trading` | `nbp:{accountId}:{seq}` |
| IB rebate / override / CPA | `company_ib_expense` | `company_partner_payable` | `ibc:{commissionId}` |
| Partner payout to bank | `company_partner_payable` | `company_bank` | `payout:{id}` |
| Demo top-up / reset | `demo_house` | `demo_trading` | `demo:{accountId}:{n}` |

## 6. API conventions

- JSON over HTTPS. Auth: `Authorization: Bearer <session token>`. Errors: `{ "error": { "code", "message", "details?" } }` (throw `AppError`).
- Money in JSON is integer minor units with a `…Minor` suffix; volume is `volumeCl`; timestamps are epoch ms; field names are camelCase.
- Every money-moving POST requires an `Idempotency-Key` header and uses `idempotent(scope, key, body, fn)` from `core/http.ts`.
- Guards: `requireAuth(req)`, `requireRole(req, 'finance', 'admin')`, `requireStaff(req)`. A client may only ever touch their own rows — check ownership on every id.
- Every staff read of a client's data calls `services.identity.recordDataAccess(actor, clientUserId, what)`. Every staff action calls `audit()`.
- Each owner documents their endpoints in `docs/api/<module>.md` (method, path, roles, request, response, error codes).

Route prefixes:

| Owner | Prefixes |
|---|---|
| Lead (core) | `/api/health`, `/api/public/config`, `/api/notifications`, `/api/qa/report`, `/ws` |
| Agent 5 | `/api/auth/*`, `/api/onboarding/*`, `/api/kyc/*`, `/api/legal/*`, `/api/backoffice/compliance/*`, `/api/backoffice/staff/*` |
| Agent 4 | `/api/accounts/*`, `/api/wallet/*`, `/api/funding/*`, `/api/statements/*`, `/api/backoffice/finance/*`, `/api/psp/*` (test-mode provider) |
| Agent 3 | `/api/market/*`, `/api/trading/*`, `/api/backoffice/dealing/*` |
| Agent 6 | `/api/partners/*`, `/api/backoffice/partners/*` |
| Agent 7 | `/api/backoffice/dashboard*`, `/api/backoffice/clients*`, `/api/backoffice/config*`, `/api/backoffice/audit*`, `/api/backoffice/export*`, `/api/support/*`, `/api/backoffice/support/*` |

Fixed shapes the shared front end already depends on (Agent 5):

```
POST /api/auth/login   {email, password}            → {token, twofa: 'required' | 'setup_required', user:{id,role,email,lang}}
POST /api/auth/2fa/setup   (Bearer)                 → {secret, otpauthUri}
POST /api/auth/2fa/verify  (Bearer) {code}          → {ok:true, user}        // session becomes fully signed in
GET  /api/auth/me          (Bearer, 2FA passed)     → {user, client: ClientStatus|null, partner: {...}|null}
POST /api/auth/logout      (Bearer)                 → {ok:true}
```
`verifySession()` returns a user only after the 2FA step is passed.

WebSocket `/ws` (see `core/hub.ts`): `{op:'auth',token}`, `{op:'sub',ch:['prices']}` → `{ch:'prices',d:[[symbol,bid,ask,ts,seq],…]}` (raw feed quotes;
the client applies the account-type mark-up from config for display, the engine applies it for execution);
per-user pushes `{ch:'user',type,d}` with types `notification`, `account` (summary), `positions`, `orders`; staff channels `dealing`, `backoffice`.

## 7. How each hard rule is enforced

### Rule 1 — No real money or live trade before approval; leverage caps always apply
- One gate: `ClientStatus.liveTradingAllowed` (identity). True only when ID **and** address are approved, screening is clear and the appropriateness test is passed (config `appropriateness.failRule`).
- Funding: while the gate is false, total real deposits may not exceed `limits.preKycTestDepositMinor`; a live account can be opened but not traded. Blocked attempts are audited (`deposit.blocked`).
- Trading: every order on a non-demo account checks the gate inside the same transaction as the fill; failures are rejected and audited (`order.blocked`). Clients who fail the test stay on demo.
- Leverage: account leverage can only be set ≤ `maxSelectableLeverage(category)`; and **on every order** the engine uses `min(account.leverage, leverageCap(category, instrument class))` for margin, so no position can exceed the cap even if config or category changes later. Requests above the cap are rejected with an explanation (ACC-05).
- Demo money lives in the `demo` ledger domain and can never be transferred to a wallet.

### Rule 2 — Book everything exactly once, in a ledger that never changes
- Every movement is one `post()` with a deterministic idempotency key (table in §5) → a retry, double-click, job re-run or crash-replay finds the key and writes nothing.
- HTTP layer: `idempotent()` stores the first response per `(scope, key)` and replays it.
- DB triggers forbid UPDATE/DELETE on `ledger_entries`, `ledger_lines`, `audit_log`; entries are hash-chained. Corrections are new reversing entries.
- Client money is a separate ledger domain; cross-domain entries get automatic settlement lines so each domain balances alone.
- There is no balance column outside `ledger_balances`, which is updated in the same transaction as the lines. `verifyIntegrity()` proves: entries balance, domains balance, stored balances = Σ lines, hash chain intact, client liabilities = client assets. It runs nightly (reconciliation job) and in QA.
- Payment provider calls are made by a retried job; the provider reference + deposit id make completion idempotent.

### Rule 3 — Fast at a news release: 5,000 streams, 500 orders/s, < 100 ms, no double fill
- Order path is fully in-process and synchronous: validate → price from `priceCache` → margin check on in-memory account state → one SQLite transaction (order, fill, position, ledger) → reply. No network hop, no await between check and write.
- `orders` has `UNIQUE(account_id, client_order_id)`; a repeated `clientOrderId` returns the original result.
- Prices: the engine batches ticks and broadcasts one pre-serialised frame per interval to all subscribers; slow sockets are skipped, never awaited.
- Per-fill `latency_us` is stored; QA reports p50/p99/max from the server and from the client side.
- Tick persistence and candles are written in batches off the order path.

### Rule 4 — Margin call, stop-out biggest loss first, never below zero
- On every tick the engine re-marks only accounts holding that symbol. Margin level = equity ÷ used margin.
- At ≤ `risk.marginCallLevelPct` (100%): one `margin.call` event + in-app alert (re-armed when the level recovers).
- At ≤ `risk.stopOutLevelPct` (50%): close the position with the largest loss, recompute, repeat until above the level or flat. Order of closure is stored in `margin_events`.
- After any close, if a retail account's balance is negative and it has no open positions, post `nbp:{…}` to bring it to exactly zero (`company_nbp_expense`), emit `margin.nbp_reset`, alert the client. Visible on the statement.
- The simulator can gap a price on demand (`/api/backoffice/dealing/sim/gap`) so this is testable.

### Rule 5 — Protect sensitive data; record everything
- ID documents: files encrypted with AES-256-GCM before they touch disk; bank IBAN, date of birth, ID number, economic profile, TOTP secret: encrypted columns (`*_enc`). Master key from `MM_MASTER_KEY` (KMS in production).
- Cards: only the provider token, brand and last 4 digits are stored. The full number is never stored or logged.
- Logging only through `core/logger.ts`, which redacts sensitive keys and scrubs PAN/IBAN patterns; error responses never echo request bodies. `audit()` redacts details the same way.
- Role-based access on every route; partners see pseudonymised client labels only; decrypting a document or bank detail requires compliance/finance/admin and writes `data_access_log`.
- Reconstruction: `orders`, `fills` (with raw bid/ask and tick sequence), `order_events`, `price_ticks`, `margin_events`, `ledger_*`, `audit_log` (config changes with old/new values). Compliance can export a client's full history.

## 8. Coding conventions (all agents)

- Backend TypeScript runs directly on Node (type stripping): **no `enum`, no `namespace`, no constructor parameter properties**; import local files with the `.ts` extension; use `import type` for types. Frontend imports have no extension.
- Do **not** run `npm install` or add dependencies. Available: fastify, @fastify/websocket, @fastify/multipart, @fastify/static, pdfkit, ws, react, react-dom, react-router-dom, lightweight-charts, playwright-core. Ask the lead if something is missing.
- DB access only via `core/db.ts` (`get`, `all`, `run`, `tx`). `tx()` callbacks are synchronous. Never `await` between a check and the write that depends on it.
- Money: integers in minor units, always. Round once, at the moment an amount is created; never store floats of money.
- Never use `console.log` for anything that may contain client data; use `log`.
- Read config with `cfg()` at the time of use; never copy a business value into code.
- Tests: `backend/src/modules/<name>/*.test.ts`, run with `node --test backend/src/modules/<name>/`. Boot with `testBoot()` from `backend/src/testkit.ts` (in-memory DB + fakes). Do not listen on port 4000 in tests; use `app.inject()` or port 0.
- Typecheck your files: `npx tsc -p backend/tsconfig.json --noEmit` (or `frontend/tsconfig.json`); ignore errors in other owners' folders while they are still working.
- Front end: every string through `t()`/`tr()` with **both** `en` and `ar`; use `Shell`, `Card`, `DataTable`, `StatusBadge`, `Field`, `Modal`, `Ph` from `shared`; colours only from `styles.css`; logical CSS properties for RTL; works at 360 px wide; labelled controls, keyboard reachable, `aria-live` for updates. Add `data-testid` attributes on key controls for QA.
- Placeholders stay visible: legal values are literally `[REGULATOR NAME]` etc.; numeric defaults listed in `config.unconfirmed` are wrapped with `<Ph path="…">`.

## 9. Delivery phases and the review gate

1. **Plan** (lead): this document, `COMPLIANCE.md`, repo scaffold, core kernel + tests, schema baselines, shared UI kit.
2. **Build A** (parallel): Agents 3, 4, 5, 6, 7 build their backend modules + `docs/api/*.md` + tests; Agent 2 builds the public website and notification bell.
3. **Build B** (parallel): lead wires the full system; Agent 2 builds portal + MenaTrader; Agent 6 the IB portal; Agent 7 the back-office UI; Agent 8 writes hard-rule and load tests.
4. **Prove**: Agent 8 runs every hard-rule test and the end-to-end journeys (phone + desktop, English + Arabic), reports bugs to owners, re-tests, publishes `/report`.
5. **Gate**: the lead reviews each part against the five hard rules before it counts as merged. Nothing is "done" until its tests pass in the integrated system.

## 10. Known simplifications (documented, not hidden)

- Liquidity feed, payment provider, KYC vendor, sanctions screening and the economic calendar are **simulators** behind interfaces (`PriceFeed`, PSP client, KYC checks). Real vendors are placeholders in `COMPLIANCE.md`.
- One process, one SQLite file. The scale-out path is in §2. Failover data centre (RPO 0 / RTO 15 min) is a deployment concern not built here.
- Wallets and trading accounts must share a currency for transfers (no automatic conversion in phase 1).
- Email, SMS and phone support channels are out: the brief says there is no mail server, so all alerts are in-app.
