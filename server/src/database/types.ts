import type { CustomCharacter, FighterLoadout } from '@arena-zero/shared';

export interface UserRecord {
  id: string;
  username: string;
  passwordHash: string;
  rating: number;
  xp: number;
  credits: number;
  wins: number;
  losses: number;
  draws: number;
  unlocked: string[];
  createdAt: string;
}

export interface StoredCharacter {
  id: string;
  userId: string;
  character: CustomCharacter;
  createdAt: string;
  updatedAt: string;
}

export interface MatchRecord {
  id: string;
  mode: 'quick' | 'room';
  ranked: boolean;
  p1User: string | null;
  p2User: string | null;
  p1Name: string;
  p2Name: string;
  p1Loadout: FighterLoadout;
  p2Loadout: FighterLoadout;
  winner: number;
  reason: string;
  frames: number;
  stats: unknown;
  createdAt: string;
}

export interface ArcadeRunRecord {
  id: string;
  userId: string;
  character: string;
  difficulty: string;
  cleared: boolean;
  score: number;
  stages: number;
  createdAt: string;
}

export interface StatsPatch {
  ratingDelta?: number;
  xpDelta?: number;
  creditsDelta?: number;
  win?: boolean;
  loss?: boolean;
  draw?: boolean;
  unlock?: string;
}

/** Contrato de persistência. Implementações: PostgreSQL (produção) e memória/arquivo (desenvolvimento). */
export interface Store {
  readonly kind: 'postgres' | 'memory';
  init(): Promise<void>;
  close(): Promise<void>;
  createUser(username: string, passwordHash: string): Promise<UserRecord>;
  getUserByName(username: string): Promise<UserRecord | null>;
  getUserById(id: string): Promise<UserRecord | null>;
  updateUserStats(id: string, patch: StatsPatch): Promise<UserRecord | null>;
  touchLogin(id: string): Promise<void>;
  listCharacters(userId: string): Promise<StoredCharacter[]>;
  saveCharacter(userId: string, ch: CustomCharacter, id?: string): Promise<StoredCharacter | null>;
  deleteCharacter(userId: string, id: string): Promise<boolean>;
  countCharacters(userId: string): Promise<number>;
  addMatch(m: Omit<MatchRecord, 'id' | 'createdAt'>): Promise<MatchRecord>;
  listMatches(userId: string, limit: number): Promise<MatchRecord[]>;
  addArcadeRun(r: Omit<ArcadeRunRecord, 'id' | 'createdAt'>): Promise<ArcadeRunRecord>;
  listArcadeRuns(userId: string, limit: number): Promise<ArcadeRunRecord[]>;
  leaderboard(limit: number): Promise<Pick<UserRecord, 'id' | 'username' | 'rating' | 'wins' | 'losses'>[]>;
}

export class ConflictError extends Error {}
