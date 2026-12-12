-- 00_core.sql — OWNER: Lead architect (Agent 1). Do not edit from other modules.
-- Money is always INTEGER minor units (cents / fils). Timestamps are INTEGER epoch milliseconds (UTC).

-- ───────────── Double-entry ledger (hard rule 2) ─────────────
CREATE TABLE IF NOT EXISTS ledger_accounts (
  id            TEXT PRIMARY KEY,            -- e.g. client_wallet:U123:USD
  domain        TEXT NOT NULL CHECK (domain IN ('client','company','demo')),
  type          TEXT NOT NULL CHECK (type IN ('asset','liability','revenue','expense')),
  currency      TEXT NOT NULL,
  owner_user_id TEXT,
  created_at    INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS ledger_entries (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT NOT NULL UNIQUE,      -- exactly-once booking
  kind            TEXT NOT NULL,             -- deposit | withdrawal | transfer | trade_pnl | commission | swap | ib_commission | nbp_reset | ...
  ref_type        TEXT,
  ref_id          TEXT,
  memo            TEXT,
  created_by      TEXT,
  created_at      INTEGER NOT NULL,
  prev_hash       TEXT NOT NULL,
  hash            TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS ledger_lines (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id     INTEGER NOT NULL REFERENCES ledger_entries(id),
  account_id   TEXT NOT NULL REFERENCES ledger_accounts(id),
  amount_minor INTEGER NOT NULL,             -- debit > 0, credit < 0; lines of an entry sum to 0 per currency
  currency     TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_ledger_lines_account ON ledger_lines(account_id, id);
CREATE INDEX IF NOT EXISTS ix_ledger_lines_entry ON ledger_lines(entry_id);
CREATE INDEX IF NOT EXISTS ix_ledger_entries_ref ON ledger_entries(ref_type, ref_id);

-- Past entries never change: no UPDATE, no DELETE. Corrections are new reversing entries.
CREATE TRIGGER IF NOT EXISTS trg_ledger_entries_no_update BEFORE UPDATE ON ledger_entries
BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_ledger_entries_no_delete BEFORE DELETE ON ledger_entries
BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_ledger_lines_no_update BEFORE UPDATE ON ledger_lines
BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_ledger_lines_no_delete BEFORE DELETE ON ledger_lines
BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;

-- Materialised running balance (raw signed sum of lines). The ONLY stored balance in the system.
-- Wallet / trading-account balances are read from here; QA proves it equals SUM(ledger_lines).
CREATE TABLE IF NOT EXISTS ledger_balances (
  account_id    TEXT PRIMARY KEY REFERENCES ledger_accounts(id),
  balance_minor INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL
) STRICT;

-- ───────────── Audit trail (hard rule 5, GEN-06, GEN-07) ─────────────
CREATE TABLE IF NOT EXISTS audit_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           INTEGER NOT NULL,
  actor_id     TEXT,
  actor_role   TEXT,
  action       TEXT NOT NULL,                -- e.g. config.changed, kyc.approved, order.rejected
  entity       TEXT,
  entity_id    TEXT,
  details_json TEXT,                         -- always passed through redact()
  ip           TEXT,
  prev_hash    TEXT NOT NULL,
  hash         TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_audit_entity ON audit_log(entity, entity_id);
CREATE INDEX IF NOT EXISTS ix_audit_action ON audit_log(action, ts);
CREATE TRIGGER IF NOT EXISTS trg_audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;

-- ───────────── In-app notifications (no mail server: all alerts are in-app) ─────────────
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL,
  type       TEXT NOT NULL,                  -- fill | margin_call | stop_out | deposit | withdrawal | kyc | commission | system | price_alert
  severity   TEXT NOT NULL DEFAULT 'info',   -- info | success | warning | danger
  title_en   TEXT NOT NULL,
  title_ar   TEXT NOT NULL,
  body_en    TEXT NOT NULL DEFAULT '',
  body_ar    TEXT NOT NULL DEFAULT '',
  data_json  TEXT,
  created_at INTEGER NOT NULL,
  read_at    INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications(user_id, id);

-- ───────────── Background jobs with automatic retries ─────────────
CREATE TABLE IF NOT EXISTS jobs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  type         TEXT NOT NULL,
  dedupe_key   TEXT UNIQUE,                  -- optional: enqueue-once key
  payload_json TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  attempts     INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 8,
  run_at       INTEGER NOT NULL,
  last_error   TEXT,
  created_at   INTEGER NOT NULL,
  finished_at  INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS ix_jobs_due ON jobs(status, run_at);

-- ───────────── Config overrides (staff edits on top of config/business.config.json) ─────────────
CREATE TABLE IF NOT EXISTS config_overrides (
  path       TEXT PRIMARY KEY,               -- dotted path, e.g. risk.stopOutLevelPct
  value_json TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

-- ───────────── HTTP-level idempotency (double-click / retry / dropped connection) ─────────────
CREATE TABLE IF NOT EXISTS idempotency_keys (
  scope         TEXT NOT NULL,               -- e.g. deposit:U123
  key           TEXT NOT NULL,
  request_hash  TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('in_progress','done')),
  response_json TEXT,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (scope, key)
) STRICT;
