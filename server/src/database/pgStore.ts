import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { CustomCharacter } from '@arena-zero/shared';
import { log } from '../services/logger';
import { MIGRATIONS } from './migrations';
import {
  ConflictError, type ArcadeRunRecord, type MatchRecord, type StatsPatch, type Store, type StoredCharacter, type UserRecord,
} from './types';

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

function toUser(r: Row): UserRecord {
  return {
    id: String(r.id), username: String(r.username), passwordHash: String(r.password_hash),
    rating: Number(r.rating), xp: Number(r.xp), credits: Number(r.credits),
    wins: Number(r.wins), losses: Number(r.losses), draws: Number(r.draws),
    unlocked: (r.unlocked as string[]) ?? [], createdAt: iso(r.created_at),
  };
}
function toChar(r: Row): StoredCharacter {
  return { id: String(r.id), userId: String(r.user_id), character: { ...(r.data as CustomCharacter), id: String(r.id) }, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) };
}
function toMatch(r: Row): MatchRecord {
  return {
    id: String(r.id), mode: r.mode as MatchRecord['mode'], ranked: !!r.ranked,
    p1User: (r.p1_user as string) ?? null, p2User: (r.p2_user as string) ?? null,
    p1Name: String(r.p1_name), p2Name: String(r.p2_name),
    p1Loadout: r.p1_loadout as MatchRecord['p1Loadout'], p2Loadout: r.p2_loadout as MatchRecord['p2Loadout'],
    winner: Number(r.winner), reason: String(r.reason), frames: Number(r.frames), stats: r.stats, createdAt: iso(r.created_at),
  };
}

export class PgStore implements Store {
  readonly kind = 'postgres' as const;
  private pool: pg.Pool;

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30000 });
    this.pool.on('error', (e) => log.error('db', 'erro no pool', { error: e.message }));
  }

  async init(): Promise<void> {
    const c = await this.pool.connect();
    try {
      await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
      const done = new Set((await c.query('SELECT version FROM schema_migrations')).rows.map((r) => Number(r.version)));
      for (const m of MIGRATIONS) {
        if (done.has(m.version)) continue;
        await c.query('BEGIN');
        try {
          await c.query(m.sql);
          await c.query('INSERT INTO schema_migrations(version, name) VALUES ($1, $2)', [m.version, m.name]);
          await c.query('COMMIT');
          log.info('db', `migração aplicada: ${m.version}_${m.name}`);
        } catch (e) {
          await c.query('ROLLBACK');
          throw e;
        }
      }
    } finally {
      c.release();
    }
  }

  async close(): Promise<void> { await this.pool.end(); }

  async createUser(username: string, passwordHash: string): Promise<UserRecord> {
    try {
      const r = await this.pool.query(
        'INSERT INTO users(id, username, username_lower, password_hash) VALUES ($1,$2,$3,$4) RETURNING *',
        [randomUUID(), username, username.toLowerCase(), passwordHash],
      );
      return toUser(r.rows[0]);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictError('Nome de usuário já existe');
      throw e;
    }
  }

  async getUserByName(username: string): Promise<UserRecord | null> {
    const r = await this.pool.query('SELECT * FROM users WHERE username_lower = $1', [username.toLowerCase()]);
    return r.rows[0] ? toUser(r.rows[0]) : null;
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const r = await this.pool.query('SELECT * FROM users WHERE id = $1', [id]);
    return r.rows[0] ? toUser(r.rows[0]) : null;
  }

  async updateUserStats(id: string, p: StatsPatch): Promise<UserRecord | null> {
    const r = await this.pool.query(
      `UPDATE users SET
         rating = GREATEST(0, rating + $2), xp = xp + $3, credits = GREATEST(0, credits + $4),
         wins = wins + $5, losses = losses + $6, draws = draws + $7,
         unlocked = CASE WHEN $8::text IS NULL OR $8 = ANY(unlocked) THEN unlocked ELSE array_append(unlocked, $8) END
       WHERE id = $1 RETURNING *`,
      [id, p.ratingDelta ?? 0, p.xpDelta ?? 0, p.creditsDelta ?? 0, p.win ? 1 : 0, p.loss ? 1 : 0, p.draw ? 1 : 0, p.unlock ?? null],
    );
    return r.rows[0] ? toUser(r.rows[0]) : null;
  }

  async touchLogin(id: string): Promise<void> {
    await this.pool.query('UPDATE users SET last_login = now() WHERE id = $1', [id]);
  }

  async listCharacters(userId: string): Promise<StoredCharacter[]> {
    const r = await this.pool.query('SELECT * FROM characters WHERE user_id = $1 ORDER BY updated_at DESC', [userId]);
    return r.rows.map(toChar);
  }

  async countCharacters(userId: string): Promise<number> {
    const r = await this.pool.query('SELECT count(*)::int AS n FROM characters WHERE user_id = $1', [userId]);
    return Number(r.rows[0].n);
  }

  async saveCharacter(userId: string, ch: CustomCharacter, id?: string): Promise<StoredCharacter | null> {
    const data = { ...ch, id: undefined };
    if (id) {
      const r = await this.pool.query(
        'UPDATE characters SET name = $3, data = $4, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING *',
        [id, userId, ch.name, data],
      );
      return r.rows[0] ? toChar(r.rows[0]) : null;
    }
    const r = await this.pool.query(
      'INSERT INTO characters(id, user_id, name, data) VALUES ($1,$2,$3,$4) RETURNING *',
      [randomUUID(), userId, ch.name, data],
    );
    return toChar(r.rows[0]);
  }

  async deleteCharacter(userId: string, id: string): Promise<boolean> {
    const r = await this.pool.query('DELETE FROM characters WHERE id = $1 AND user_id = $2', [id, userId]);
    return (r.rowCount ?? 0) > 0;
  }

  async addMatch(m: Omit<MatchRecord, 'id' | 'createdAt'>): Promise<MatchRecord> {
    const r = await this.pool.query(
      `INSERT INTO matches(id, mode, ranked, p1_user, p2_user, p1_name, p2_name, p1_loadout, p2_loadout, winner, reason, frames, stats)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [randomUUID(), m.mode, m.ranked, m.p1User, m.p2User, m.p1Name, m.p2Name, JSON.stringify(m.p1Loadout), JSON.stringify(m.p2Loadout), m.winner, m.reason, m.frames, JSON.stringify(m.stats ?? null)],
    );
    return toMatch(r.rows[0]);
  }

  async listMatches(userId: string, limit: number): Promise<MatchRecord[]> {
    const r = await this.pool.query(
      'SELECT * FROM matches WHERE p1_user = $1 OR p2_user = $1 ORDER BY created_at DESC LIMIT $2',
      [userId, Math.min(100, limit)],
    );
    return r.rows.map(toMatch);
  }

  async addArcadeRun(a: Omit<ArcadeRunRecord, 'id' | 'createdAt'>): Promise<ArcadeRunRecord> {
    const r = await this.pool.query(
      'INSERT INTO arcade_runs(id, user_id, character, difficulty, cleared, score, stages) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [randomUUID(), a.userId, a.character, a.difficulty, a.cleared, a.score, a.stages],
    );
    const x = r.rows[0];
    return { id: x.id, userId: x.user_id, character: x.character, difficulty: x.difficulty, cleared: x.cleared, score: x.score, stages: x.stages, createdAt: iso(x.created_at) };
  }

  async listArcadeRuns(userId: string, limit: number): Promise<ArcadeRunRecord[]> {
    const r = await this.pool.query('SELECT * FROM arcade_runs WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [userId, Math.min(100, limit)]);
    return r.rows.map((x) => ({ id: x.id, userId: x.user_id, character: x.character, difficulty: x.difficulty, cleared: x.cleared, score: x.score, stages: x.stages, createdAt: iso(x.created_at) }));
  }

  async leaderboard(limit: number) {
    const r = await this.pool.query('SELECT id, username, rating, wins, losses FROM users ORDER BY rating DESC, wins DESC LIMIT $1', [Math.min(100, limit)]);
    return r.rows.map((x) => ({ id: String(x.id), username: String(x.username), rating: Number(x.rating), wins: Number(x.wins), losses: Number(x.losses) }));
  }
}
