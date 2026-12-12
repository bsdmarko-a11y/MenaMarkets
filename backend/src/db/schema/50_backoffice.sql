-- 50_backoffice.sql — OWNER: Agent 7 (Back office and dealing dashboard). Baseline written by the lead.
-- The back-office module READS every other module's tables for dashboards and search,
-- but WRITES only its own tables. Every staff action on another module's data goes through that module's service.

CREATE TABLE IF NOT EXISTS chat_threads (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,                   -- client or partner who opened the chat
  lang       TEXT NOT NULL DEFAULT 'en',
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_chat_threads_user ON chat_threads(user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id   TEXT NOT NULL REFERENCES chat_threads(id),
  sender_id   TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ix_chat_messages_thread ON chat_messages(thread_id, id);
