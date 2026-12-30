/**
 * Migrações do PostgreSQL. Cada versão é aplicada uma única vez, em transação,
 * e registrada em schema_migrations.
 */
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'init',
    sql: `
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  rating INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  credits INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  unlocked TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS characters (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS characters_user_idx ON characters(user_id);

CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY,
  mode TEXT NOT NULL,
  ranked BOOLEAN NOT NULL DEFAULT false,
  p1_user UUID REFERENCES users(id) ON DELETE SET NULL,
  p2_user UUID REFERENCES users(id) ON DELETE SET NULL,
  p1_name TEXT NOT NULL,
  p2_name TEXT NOT NULL,
  p1_loadout JSONB NOT NULL,
  p2_loadout JSONB NOT NULL,
  winner SMALLINT NOT NULL,
  reason TEXT NOT NULL,
  frames INTEGER NOT NULL,
  stats JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS matches_p1_idx ON matches(p1_user, created_at DESC);
CREATE INDEX IF NOT EXISTS matches_p2_idx ON matches(p2_user, created_at DESC);

CREATE TABLE IF NOT EXISTS arcade_runs (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  cleared BOOLEAN NOT NULL,
  score INTEGER NOT NULL,
  stages INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS arcade_user_idx ON arcade_runs(user_id, created_at DESC);
`,
  },
  {
    version: 2,
    name: 'future_progression',
    // estrutura preparada para temporadas, conquistas e cosméticos (ainda sem regras de negócio)
    sql: `
CREATE TABLE IF NOT EXISTS seasons (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS achievements (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code)
);
CREATE TABLE IF NOT EXISTS cosmetics_owned (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item)
);
CREATE INDEX IF NOT EXISTS users_rating_idx ON users(rating DESC);
`,
  },
];
