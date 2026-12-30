import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { CustomCharacter } from '@arena-zero/shared';
import { log } from '../services/logger';
import {
  ConflictError, type ArcadeRunRecord, type MatchRecord, type StatsPatch, type Store, type StoredCharacter, type UserRecord,
} from './types';

interface Data {
  users: UserRecord[];
  characters: StoredCharacter[];
  matches: MatchRecord[];
  arcade: ArcadeRunRecord[];
}

/**
 * Armazenamento para desenvolvimento local sem PostgreSQL.
 * Mantém os dados em memória e, opcionalmente, persiste em um arquivo JSON.
 * NÃO usar em produção (sem concorrência entre processos).
 */
export class MemoryStore implements Store {
  readonly kind = 'memory' as const;
  private d: Data = { users: [], characters: [], matches: [], arcade: [] };
  private timer: NodeJS.Timeout | null = null;

  constructor(private file: string | null) {}

  async init(): Promise<void> {
    if (!this.file) return;
    try {
      this.d = { ...this.d, ...JSON.parse(await readFile(this.file, 'utf8')) };
      log.info('db', `armazenamento local carregado (${this.d.users.length} usuários)`, { file: this.file });
    } catch {
      log.info('db', 'novo armazenamento local', { file: this.file });
    }
  }

  async close(): Promise<void> { await this.flush(); }

  private persist(): void {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, 250);
  }

  private async flush(): Promise<void> {
    if (!this.file) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(this.d));
    await rename(tmp, this.file);
  }

  async createUser(username: string, passwordHash: string): Promise<UserRecord> {
    if (this.d.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) throw new ConflictError('Nome de usuário já existe');
    const u: UserRecord = { id: randomUUID(), username, passwordHash, rating: 1000, xp: 0, credits: 0, wins: 0, losses: 0, draws: 0, unlocked: [], createdAt: new Date().toISOString() };
    this.d.users.push(u);
    this.persist();
    return { ...u };
  }

  async getUserByName(username: string) {
    const u = this.d.users.find((x) => x.username.toLowerCase() === username.toLowerCase());
    return u ? { ...u, unlocked: [...u.unlocked] } : null;
  }

  async getUserById(id: string) {
    const u = this.d.users.find((x) => x.id === id);
    return u ? { ...u, unlocked: [...u.unlocked] } : null;
  }

  async updateUserStats(id: string, p: StatsPatch) {
    const u = this.d.users.find((x) => x.id === id);
    if (!u) return null;
    u.rating = Math.max(0, u.rating + (p.ratingDelta ?? 0));
    u.xp += p.xpDelta ?? 0;
    u.credits = Math.max(0, u.credits + (p.creditsDelta ?? 0));
    if (p.win) u.wins++;
    if (p.loss) u.losses++;
    if (p.draw) u.draws++;
    if (p.unlock && !u.unlocked.includes(p.unlock)) u.unlocked.push(p.unlock);
    this.persist();
    return { ...u, unlocked: [...u.unlocked] };
  }

  async touchLogin(): Promise<void> {}

  async listCharacters(userId: string) {
    return this.d.characters.filter((c) => c.userId === userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((c) => structuredClone(c));
  }

  async countCharacters(userId: string) { return this.d.characters.filter((c) => c.userId === userId).length; }

  async saveCharacter(userId: string, ch: CustomCharacter, id?: string) {
    const now = new Date().toISOString();
    if (id) {
      const c = this.d.characters.find((x) => x.id === id && x.userId === userId);
      if (!c) return null;
      c.character = { ...ch, id };
      c.updatedAt = now;
      this.persist();
      return structuredClone(c);
    }
    const nid = randomUUID();
    const c: StoredCharacter = { id: nid, userId, character: { ...ch, id: nid }, createdAt: now, updatedAt: now };
    this.d.characters.push(c);
    this.persist();
    return structuredClone(c);
  }

  async deleteCharacter(userId: string, id: string) {
    const n = this.d.characters.length;
    this.d.characters = this.d.characters.filter((c) => !(c.id === id && c.userId === userId));
    this.persist();
    return this.d.characters.length < n;
  }

  async addMatch(m: Omit<MatchRecord, 'id' | 'createdAt'>) {
    const r: MatchRecord = { ...m, id: randomUUID(), createdAt: new Date().toISOString() };
    this.d.matches.push(r);
    if (this.d.matches.length > 5000) this.d.matches.shift();
    this.persist();
    return r;
  }

  async listMatches(userId: string, limit: number) {
    return this.d.matches.filter((m) => m.p1User === userId || m.p2User === userId).slice(-limit).reverse();
  }

  async addArcadeRun(a: Omit<ArcadeRunRecord, 'id' | 'createdAt'>) {
    const r: ArcadeRunRecord = { ...a, id: randomUUID(), createdAt: new Date().toISOString() };
    this.d.arcade.push(r);
    this.persist();
    return r;
  }

  async listArcadeRuns(userId: string, limit: number) {
    return this.d.arcade.filter((a) => a.userId === userId).slice(-limit).reverse();
  }

  async leaderboard(limit: number) {
    return [...this.d.users].sort((a, b) => b.rating - a.rating || b.wins - a.wins).slice(0, limit)
      .map((u) => ({ id: u.id, username: u.username, rating: u.rating, wins: u.wins, losses: u.losses }));
  }
}
