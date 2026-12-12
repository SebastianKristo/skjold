CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  pw_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS workspaces (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version INT NOT NULL DEFAULT 0,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS history (
  id BIGSERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INT NOT NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS history_user ON history(user_id, version DESC);
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  user_id INT,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_usage (
  id BIGSERIAL PRIMARY KEY,
  month TEXT NOT NULL,
  provider TEXT NOT NULL,
  cost_nok NUMERIC NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member';
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS published (
  slug TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL,
  pw_hash TEXT,
  indexable BOOLEAN NOT NULL DEFAULT false,
  expires TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS published_page ON published(user_id, page_id);
CREATE TABLE IF NOT EXISTS page_views (
  slug TEXT NOT NULL,
  day DATE NOT NULL,
  count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (slug, day)
);
CREATE TABLE IF NOT EXISTS webhooks (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS api_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS shares (
  owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL,
  member_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'edit',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, page_id, member_id)
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS picture TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS skjold_sub TEXT;
-- Hvordan økten ble startet: 'skjold' for «Logg inn med Skjold». Brukes til Skjold-ringen.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS via TEXT;
-- Synk med Skjold Kalender (kalender.js): nøkler med scope gjelder bare sine ruter, og koblingen til Skjoldlab per bruker.
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS scope TEXT;
CREATE TABLE IF NOT EXISTS kalender_kobling (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  token TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_at TIMESTAMPTZ,
  error TEXT
);
-- Google Kalender fra Skjold-kontoen (google.js): bare at brukeren bruker koblingen på Skjold-kontoen. Ingen token lagres.
CREATE TABLE IF NOT EXISTS google_konto (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- av=true: brukeren har valgt «Slutt å bruke», så Google Kalender fra Skjold-kontoen slås ikke på automatisk.
ALTER TABLE google_konto ADD COLUMN IF NOT EXISTS av BOOLEAN NOT NULL DEFAULT false;
-- «Publiser som nettside» (publisering.js): tilgang, undersider, visning, manuell oppdatering og publiseringstoken for filer.
ALTER TABLE published ADD COLUMN IF NOT EXISTS access TEXT NOT NULL DEFAULT 'public';
ALTER TABLE published ADD COLUMN IF NOT EXISTS subpages BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE published ADD COLUMN IF NOT EXISTS show_author BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE published ADD COLUMN IF NOT EXISTS show_updated BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE published ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE published ADD COLUMN IF NOT EXISTS snapshot JSONB;
ALTER TABLE published ADD COLUMN IF NOT EXISTS snapshot_at TIMESTAMPTZ;
ALTER TABLE published ADD COLUMN IF NOT EXISTS token TEXT;
UPDATE published SET access='password' WHERE pw_hash IS NOT NULL AND access='public';
-- Skjold Cloud (cloud.js): sid fra «Logg inn med Skjold» for felles utlogging, og claims fra familiekontoen (barn, grenser …).
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS skjold_sid TEXT;
CREATE INDEX IF NOT EXISTS sessions_skjold_sid ON sessions(skjold_sid) WHERE skjold_sid IS NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS skjold_claims JSONB;
