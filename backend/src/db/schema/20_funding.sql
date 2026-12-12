-- 20_funding.sql — OWNER: Agent 4 (Accounts and funding). Baseline written by the lead.
-- The owner may ADD tables/columns/indexes here; existing column names are a contract.
-- NOTE: there is deliberately NO balance column anywhere. Balances live in core ledger_balances:
--   wallet          -> ledger account  client_wallet:{userId}:{CCY}
--   trading account -> ledger account  client_trading:{accountId}   (demo: demo_trading:{accountId})

CREATE TABLE IF NOT EXISTS trading_accounts (
  id         TEXT PRIMARY KEY,                -- account number, e.g. 7000123
  user_id    TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('standard','raw','demo')),   -- pricing model; demo prices like standard
  islamic    INTEGER NOT NULL DEFAULT 0,      -- swap-free flag on a standard/raw account
  is_demo    INTEGER NOT NULL DEFAULT 0,
  currency   TEXT NOT NULL,
  leverage   INTEGER NOT NULL,                -- client-selected max leverage; engine uses min(this, cap for class+category)
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled','closed')),
  created_at INTEGER NOT NULL,
  last_activity_at INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS ix_trading_accounts_user ON trading_accounts(user_id);

CREATE TABLE IF NOT EXISTS deposits (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL,
  currency        TEXT NOT NULL,
  amount_minor    INTEGER NOT NULL CHECK (amount_minor > 0),
  method          TEXT NOT NULL CHECK (method IN ('card','wire')),
  status          TEXT NOT NULL CHECK (status IN ('pending','awaiting_confirmation','completed','failed','rejected')),
  idempotency_key TEXT NOT NULL,
  psp_ref         TEXT,                       -- payment provider reference (test mode)
  card_token      TEXT,                       -- provider token; full card number is NEVER stored
  card_brand      TEXT,
  card_last4      TEXT,
  wire_reference  TEXT,
  refunded_minor  INTEGER NOT NULL DEFAULT 0, -- amount already returned to this source by withdrawals
  failure_reason  TEXT,
  created_at      INTEGER NOT NULL,
  completed_at    INTEGER,
  confirmed_by    TEXT,
  UNIQUE (user_id, idempotency_key)
) STRICT;
CREATE INDEX IF NOT EXISTS ix_deposits_user ON deposits(user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_deposits_status ON deposits(status);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  holder_name TEXT NOT NULL,                  -- must match the client's name (no third-party payouts)
  bank_name   TEXT NOT NULL,
  iban_enc    TEXT NOT NULL,                  -- encrypted
  iban_last4  TEXT NOT NULL,
  verified    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS withdrawals (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL,
  currency        TEXT NOT NULL,
  amount_minor    INTEGER NOT NULL CHECK (amount_minor > 0),
  method          TEXT NOT NULL CHECK (method IN ('card_refund','wire')),
  source_deposit_id TEXT,                     -- card_refund: the deposit being refunded
  bank_account_id TEXT,                       -- wire: verified bank account in the client's own name
  status          TEXT NOT NULL CHECK (status IN ('pending_approval','approved','paid','rejected','failed','cancelled')),
  idempotency_key TEXT NOT NULL,
  margin_impact_json TEXT,                    -- snapshot shown to finance
  reason          TEXT,
  created_at      INTEGER NOT NULL,
  decided_by      TEXT,
  decided_at      INTEGER,
  paid_at         INTEGER,
  UNIQUE (user_id, idempotency_key)
) STRICT;
CREATE INDEX IF NOT EXISTS ix_withdrawals_status ON withdrawals(status);
CREATE INDEX IF NOT EXISTS ix_withdrawals_user ON withdrawals(user_id, created_at);

CREATE TABLE IF NOT EXISTS transfers (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL,
  from_ref        TEXT NOT NULL,              -- 'wallet:USD' or trading account id
  to_ref          TEXT NOT NULL,
  currency        TEXT NOT NULL,
  amount_minor    INTEGER NOT NULL CHECK (amount_minor > 0),
  idempotency_key TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  UNIQUE (user_id, idempotency_key)
) STRICT;

CREATE TABLE IF NOT EXISTS reconciliation_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  run_date    TEXT NOT NULL,                  -- YYYY-MM-DD
  status      TEXT NOT NULL CHECK (status IN ('ok','breaks')),
  totals_json TEXT NOT NULL,
  breaks_json TEXT NOT NULL,
  created_at  INTEGER NOT NULL
) STRICT;
