-- 40_partners.sql — OWNER: Agent 6 (Partnership and IB). Baseline written by the lead.
-- The owner may ADD tables/columns/indexes here; existing column names are a contract.
-- Partner commission balance lives in the ledger: partner_commission:{partnerId}:USD (company domain, NOT client money).

CREATE TABLE IF NOT EXISTS partners (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL UNIQUE,     -- users.id with role ib_partner
  type              TEXT NOT NULL CHECK (type IN ('ib','affiliate')),
  entity_type       TEXT NOT NULL DEFAULT 'individual' CHECK (entity_type IN ('individual','company')),
  display_name      TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  referral_code     TEXT NOT NULL UNIQUE,
  parent_partner_id TEXT,                     -- master IB (two levels max)
  created_at        INTEGER NOT NULL,
  approved_at       INTEGER,
  approved_by       TEXT
) STRICT;

-- First valid referral wins, for good (COM-02).
CREATE TABLE IF NOT EXISTS referrals (
  client_user_id TEXT PRIMARY KEY,
  partner_id     TEXT NOT NULL,
  code           TEXT NOT NULL,
  campaign       TEXT,
  created_at     INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_referrals_partner ON referrals(partner_id);

CREATE TABLE IF NOT EXISTS commissions (
  id              TEXT PRIMARY KEY,
  partner_id      TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('rebate','override','cpa','adjustment')),
  source_type     TEXT NOT NULL,              -- fill | client | manual
  source_id       TEXT NOT NULL,              -- closing fill id / client user id / adjustment id
  client_user_id  TEXT,
  account_id      TEXT,
  symbol          TEXT,
  volume_cl       INTEGER,
  amount_minor    INTEGER NOT NULL,
  currency        TEXT NOT NULL,
  level           INTEGER NOT NULL DEFAULT 1, -- 1 = direct IB, 2 = master override
  status          TEXT NOT NULL CHECK (status IN ('booked','flagged')),   -- flagged = anti-abuse, not paid
  flag_reason     TEXT,
  ledger_entry_id INTEGER,
  created_at      INTEGER NOT NULL,
  UNIQUE (partner_id, kind, source_type, source_id)                       -- exactly once
) STRICT;
CREATE INDEX IF NOT EXISTS ix_commissions_partner ON commissions(partner_id, created_at);

CREATE TABLE IF NOT EXISTS partner_payouts (
  id              TEXT PRIMARY KEY,
  partner_id      TEXT NOT NULL,
  amount_minor    INTEGER NOT NULL CHECK (amount_minor > 0),
  currency        TEXT NOT NULL,
  method          TEXT NOT NULL CHECK (method IN ('bank','trading_account')),
  destination_ref TEXT,
  status          TEXT NOT NULL CHECK (status IN ('pending_approval','paid','rejected')),
  idempotency_key TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  decided_by      TEXT,
  decided_at      INTEGER,
  reason          TEXT,
  UNIQUE (partner_id, idempotency_key)
) STRICT;
