-- Lược đồ D1 cho thiệp cưới (Cloudflare Workers)
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rsvp (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, attending TEXT, guests INTEGER,
  side TEXT, message TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login_fail (ip TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS login_fail_ip ON login_fail (ip, ts);
