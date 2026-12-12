-- 30_trading.sql — OWNER: Agent 3 (Trading engine). Baseline written by the lead.
-- The owner may ADD tables/columns/indexes here; existing column names are a contract.
-- volume_cl = volume in centi-lots (0.01 lot = 1). Prices are REAL. Money is INTEGER minor units of the ACCOUNT currency.

CREATE TABLE IF NOT EXISTS orders (
  id              TEXT PRIMARY KEY,
  client_order_id TEXT NOT NULL,              -- idempotency: the same client_order_id never fills twice
  account_id      TEXT NOT NULL,
  user_id         TEXT NOT NULL,
  symbol          TEXT NOT NULL,
  side            TEXT NOT NULL CHECK (side IN ('buy','sell')),
  type            TEXT NOT NULL CHECK (type IN ('market','limit','stop')),
  volume_cl       INTEGER NOT NULL CHECK (volume_cl > 0),
  price           REAL,                       -- trigger price for limit/stop
  sl              REAL,
  tp              REAL,
  expires_at      INTEGER,                    -- null = good-till-cancelled
  status          TEXT NOT NULL CHECK (status IN ('pending','filled','cancelled','rejected','expired')),
  reject_reason   TEXT,
  position_id     TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (account_id, client_order_id)
) STRICT;
CREATE INDEX IF NOT EXISTS ix_orders_account ON orders(account_id, created_at);
CREATE INDEX IF NOT EXISTS ix_orders_pending ON orders(status, symbol);

CREATE TABLE IF NOT EXISTS positions (
  id               TEXT PRIMARY KEY,
  account_id       TEXT NOT NULL,
  user_id          TEXT NOT NULL,
  symbol           TEXT NOT NULL,
  side             TEXT NOT NULL CHECK (side IN ('buy','sell')),
  volume_cl        INTEGER NOT NULL,          -- remaining open volume
  open_price       REAL NOT NULL,
  open_time        INTEGER NOT NULL,
  sl               REAL,
  tp               REAL,
  leverage_used    INTEGER NOT NULL,          -- min(account leverage, cap) at open
  margin_minor     INTEGER NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('open','closed')),
  close_price      REAL,
  close_time       INTEGER,
  close_reason     TEXT,                      -- client | sl | tp | stop_out | admin
  pnl_minor        INTEGER NOT NULL DEFAULT 0,       -- realised
  swap_minor       INTEGER NOT NULL DEFAULT 0,
  commission_minor INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX IF NOT EXISTS ix_positions_account ON positions(account_id, status);
CREATE INDEX IF NOT EXISTS ix_positions_symbol ON positions(symbol, status);
CREATE INDEX IF NOT EXISTS ix_positions_user ON positions(user_id, status);

-- Every execution, with every price used (hard rule 5 / EXE-10).
CREATE TABLE IF NOT EXISTS fills (
  id               TEXT PRIMARY KEY,
  order_id         TEXT,
  position_id      TEXT NOT NULL,
  account_id       TEXT NOT NULL,
  user_id          TEXT NOT NULL,
  symbol           TEXT NOT NULL,
  side             TEXT NOT NULL,
  kind             TEXT NOT NULL CHECK (kind IN ('open','close','partial_close')),
  reason           TEXT NOT NULL,             -- client | pending_trigger | sl | tp | stop_out | admin
  volume_cl        INTEGER NOT NULL,
  price            REAL NOT NULL,             -- executed price (after account-type mark-up)
  raw_bid          REAL NOT NULL,             -- feed price at the time
  raw_ask          REAL NOT NULL,
  quote_seq        INTEGER NOT NULL,          -- tick sequence used
  conv_rate        REAL NOT NULL DEFAULT 1,   -- quote-currency -> account-currency rate used
  commission_minor INTEGER NOT NULL DEFAULT 0,
  pnl_minor        INTEGER NOT NULL DEFAULT 0,
  latency_us       INTEGER,                   -- receive -> fill, microseconds
  ts               INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_fills_account ON fills(account_id, ts);
CREATE INDEX IF NOT EXISTS ix_fills_position ON fills(position_id);
CREATE INDEX IF NOT EXISTS ix_fills_order ON fills(order_id);

-- Every order/position change (modify SL/TP, cancel, expiry …).
CREATE TABLE IF NOT EXISTS order_events (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_type  TEXT NOT NULL,                    -- order | position
  ref_id    TEXT NOT NULL,
  event     TEXT NOT NULL,
  data_json TEXT,
  actor_id  TEXT,
  ts        INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_order_events_ref ON order_events(ref_type, ref_id);

-- Price history for regulatory reconstruction and charts.
CREATE TABLE IF NOT EXISTS price_ticks (
  seq    INTEGER PRIMARY KEY,
  symbol TEXT NOT NULL,
  bid    REAL NOT NULL,
  ask    REAL NOT NULL,
  ts     INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_ticks_symbol ON price_ticks(symbol, ts);

CREATE TABLE IF NOT EXISTS candles (
  symbol TEXT NOT NULL,
  tf     TEXT NOT NULL,                       -- 1m 5m 15m 30m 1h 4h 1d 1w 1M
  t      INTEGER NOT NULL,                    -- bucket start, epoch seconds
  o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL,
  PRIMARY KEY (symbol, tf, t)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS margin_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id   TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('margin_call','stop_out','nbp_reset')),
  margin_level REAL,
  details_json TEXT,
  ts           INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_margin_events_account ON margin_events(account_id, ts);

CREATE TABLE IF NOT EXISTS swap_charges (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  position_id  TEXT NOT NULL,
  account_id   TEXT NOT NULL,
  roll_date    TEXT NOT NULL,                 -- YYYY-MM-DD
  nights       INTEGER NOT NULL,              -- 1, or 3 on the triple-swap day
  amount_minor INTEGER NOT NULL,              -- negative = charged to client
  UNIQUE (position_id, roll_date)
) STRICT;

CREATE TABLE IF NOT EXISTS instrument_state (
  symbol     TEXT PRIMARY KEY,
  mode       TEXT NOT NULL DEFAULT 'open' CHECK (mode IN ('open','close_only','suspended')),
  updated_by TEXT,
  updated_at INTEGER
) STRICT;
