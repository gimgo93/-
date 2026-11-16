CREATE TABLE IF NOT EXISTS public_source_snapshots (
  snapshot_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL CHECK(length(payload_json) <= 500000),
  fetched_at TEXT NOT NULL
);
