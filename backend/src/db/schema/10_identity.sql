-- 10_identity.sql — OWNER: Agent 5 (Onboarding, KYC, security). Baseline written by the lead.
-- The owner may ADD tables/columns/indexes here; existing column names are a contract (back office reads them).

CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY,           -- U + random
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,              -- scrypt
  role            TEXT NOT NULL CHECK (role IN ('client','ib_partner','support','dealer','compliance','finance','admin')),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','locked','disabled')),
  lang            TEXT NOT NULL DEFAULT 'en',
  totp_secret_enc TEXT,                       -- encrypted authenticator secret
  totp_enabled    INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  last_login_at   INTEGER
) STRICT;

CREATE TABLE IF NOT EXISTS client_profiles (
  user_id                TEXT PRIMARY KEY REFERENCES users(id),
  client_no              INTEGER UNIQUE,      -- human-friendly client number
  full_name              TEXT NOT NULL,
  mobile                 TEXT,
  country                TEXT NOT NULL,
  nationality            TEXT,
  dob_enc                TEXT,                -- encrypted
  category               TEXT NOT NULL DEFAULT 'retail' CHECK (category IN ('retail','professional')),
  kyc_status             TEXT NOT NULL DEFAULT 'not_started' CHECK (kyc_status IN ('not_started','pending','approved','rejected')),
  appropriateness_status TEXT NOT NULL DEFAULT 'not_taken' CHECK (appropriateness_status IN ('not_taken','passed','failed')),
  appropriateness_score  INTEGER,
  screening_status       TEXT NOT NULL DEFAULT 'clear' CHECK (screening_status IN ('clear','match','pending')),
  economic_profile_enc   TEXT,                -- encrypted JSON
  id_number_enc          TEXT,                -- encrypted
  referred_by_partner_id TEXT,                -- set once at sign-up, for good (COM-02)
  created_at             INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_profiles_name ON client_profiles(full_name);
CREATE INDEX IF NOT EXISTS ix_profiles_partner ON client_profiles(referred_by_partner_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash   TEXT PRIMARY KEY,              -- sha256 of the bearer token; raw token is never stored
  user_id      TEXT NOT NULL REFERENCES users(id),
  twofa_passed INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  ip           TEXT,
  user_agent   TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS kyc_documents (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  kind         TEXT NOT NULL CHECK (kind IN ('id','address','pro_evidence','partner_licence','bank_proof')),
  filename     TEXT NOT NULL,
  mime         TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  storage_path TEXT NOT NULL,                 -- file on disk is AES-256-GCM encrypted
  sha256       TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  uploaded_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_kyc_docs_user ON kyc_documents(user_id);

-- One row per thing compliance must decide.
CREATE TABLE IF NOT EXISTS kyc_reviews (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  type         TEXT NOT NULL CHECK (type IN ('kyc','professional','partner')),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  submitted_at INTEGER NOT NULL,
  decided_by   TEXT,
  decided_at   INTEGER,
  reason       TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS ix_kyc_reviews_status ON kyc_reviews(status, type);

CREATE TABLE IF NOT EXISTS appropriateness_attempts (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  answers_json TEXT NOT NULL,
  score        INTEGER NOT NULL,
  outcome      TEXT NOT NULL CHECK (outcome IN ('passed','failed')),
  created_at   INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS legal_documents (
  doc_key        TEXT NOT NULL,               -- client_agreement | risk_disclosure | execution_policy | privacy_policy | conflicts_policy | complaints | islamic_terms | partner_agreement
  version        TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  title_en       TEXT NOT NULL,
  title_ar       TEXT NOT NULL,
  body_en        TEXT NOT NULL,
  body_ar        TEXT NOT NULL,
  is_current     INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (doc_key, version)
) STRICT;

CREATE TABLE IF NOT EXISTS legal_acceptances (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT NOT NULL REFERENCES users(id),
  doc_key     TEXT NOT NULL,
  version     TEXT NOT NULL,
  accepted_at INTEGER NOT NULL,
  ip          TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS ix_legal_acc_user ON legal_acceptances(user_id);

-- Who looked at each client's data (hard rule 5).
CREATE TABLE IF NOT EXISTS data_access_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ts             INTEGER NOT NULL,
  actor_id       TEXT NOT NULL,
  actor_role     TEXT NOT NULL,
  client_user_id TEXT NOT NULL,
  what           TEXT NOT NULL                -- profile | kyc_document | bank_details | accounts | ledger | ...
) STRICT;
CREATE INDEX IF NOT EXISTS ix_access_client ON data_access_log(client_user_id, ts);
