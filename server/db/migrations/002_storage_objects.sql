-- Durable object storage for the PostgreSQL-backed deployment. SQLite accepts BYTEA
-- as a type name too; the storage driver itself is only enabled for PostgreSQL.
CREATE TABLE storage_objects (
  storage_key TEXT PRIMARY KEY,
  data BYTEA NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  updated_at TEXT NOT NULL
);
