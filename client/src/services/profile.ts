import {
  levelFromXp, validateCustomCharacter, xpForFight, ROSTER,
  type CustomCharacter, type Difficulty, type FighterLoadout, type SimState,
} from '@arena-zero/shared';
import { api, getToken, setToken, type PublicUser } from './api';

/**
 * Perfil do jogador: progressão local (funciona offline) sincronizada com o servidor quando logado.
 * Inclui XP/nível, moedas, desbloqueios, personagens criados, histórico, estatísticas,
 * missões diárias/semanais e conquistas.
 */
export interface HistoryEntry {
  date: string;
  mode: string;
  me: string;
  opponent: string;
  result: 'vitória' | 'derrota' | 'empate';
  difficulty?: Difficulty;
  score?: number;
}

export interface Mission {
  id: string;
  text: string;
  goal: number;
  progress: number;
  reward: number;
  claimed: boolean;
  kind: 'wins' | 'combo' | 'ultimates' | 'parries' | 'perfect' | 'char' | 'fights' | 'online';
  param?: string;
}

export interface LocalProfile {
  xp: number;
  credits: number;
  unlocked: string[];
  characters: CustomCharacter[];
  history: HistoryEntry[];
  stats: { fights: number; wins: number; losses: number; maxCombo: number; perChar: Record<string, { played: number; wins: number }>; ultimates: number; parries: number; perfects: number };
  achievements: string[];
  daily: { key: string; list: Mission[] };
  weekly: { key: string; list: Mission[] };
  title: string;
}

export const ACHIEVEMENTS: { id: string; name: string; desc: string; reward: number }[] = [
  { id: 'first_win', name: 'Primeiro Sangue', desc: 'Vença sua primeira luta.', reward: 100 },
  { id: 'arcade_clear', name: 'Ponto Zero', desc: 'Termine o modo Arcade.', reward: 500 },
  { id: 'perfect', name: 'Intocável', desc: 'Vença um round sem sofrer dano.', reward: 200 },
  { id: 'combo10', name: 'Maestro', desc: 'Faça um combo de 10 golpes.', reward: 250 },
  { id: 'all_chars', name: 'Elenco Completo', desc: 'Jogue com todos os lutadores.', reward: 300 },
  { id: 'expert', name: 'Especialista', desc: 'Vença uma luta no nível Especialista.', reward: 600 },
  { id: 'wins50', name: 'Veterano', desc: 'Vença 50 lutas.', reward: 800 },
  { id: 'online_win', name: 'Conectado', desc: 'Vença uma partida online.', reward: 300 },
  { id: 'creator', name: 'Criador', desc: 'Crie seu próprio lutador.', reward: 150 },
  { id: 'parry10', name: 'Reflexos de Aço', desc: 'Acumule 10 parries.', reward: 250 },
  { id: 'ultimate10', name: 'Supremo', desc: 'Use 10 golpes supremos.', reward: 250 },
];

export const TITLES = ['Novato', 'Desafiante', 'Veterano', 'Mestre', 'Lenda', 'Zero'];

const KEY = 'az-profile-v1';
const DAILY = [
  { kind: 'wins', text: 'Vença {n} lutas', goal: 3, reward: 120 },
  { kind: 'combo', text: 'Faça um combo de {n} golpes', goal: 6, reward: 100 },
  { kind: 'ultimates', text: 'Use {n} golpes supremos', goal: 2, reward: 100 },
  { kind: 'parries', text: 'Faça {n} parries', goal: 2, reward: 120 },
  { kind: 'fights', text: 'Jogue {n} lutas', goal: 4, reward: 80 },
  { kind: 'char', text: 'Vença uma luta com {c}', goal: 1, reward: 120 },
] as const;
const WEEKLY = [
  { kind: 'wins', text: 'Vença {n} lutas', goal: 20, reward: 600 },
  { kind: 'perfect', text: 'Vença {n} rounds perfeitos', goal: 3, reward: 500 },
  { kind: 'online', text: 'Jogue {n} partidas online', goal: 5, reward: 600 },
  { kind: 'combo', text: 'Faça um combo de {n} golpes', goal: 12, reward: 400 },
] as const;

function dayKey(d = new Date()): string { return d.toISOString().slice(0, 10); }
function weekKey(d = new Date()): string { const t = new Date(d); t.setUTCDate(t.getUTCDate() - t.getUTCDay()); return t.toISOString().slice(0, 10); }
function seeded(key: string) { let x = [...key].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0; return () => { x = (x * 1103515245 + 12345) >>> 0; return x / 4294967296; }; }

function makeMissions(key: string, pool: readonly { kind: string; text: string; goal: number; reward: number }[], count: number): Mission[] {
  const r = seeded(key);
  const chars = ROSTER.filter((c) => !c.boss);
  return [...pool].sort(() => r() - 0.5).slice(0, count).map((m, i) => {
    const c = chars[Math.floor(r() * chars.length)];
    return {
      id: `${key}-${i}`, kind: m.kind as Mission['kind'], goal: m.goal, reward: m.reward, progress: 0, claimed: false,
      text: m.text.replace('{n}', String(m.goal)).replace('{c}', c.name), param: m.kind === 'char' ? c.id : undefined,
    };
  });
}

function fresh(): LocalProfile {
  return {
    xp: 0, credits: 200, unlocked: [], characters: [], history: [],
    stats: { fights: 0, wins: 0, losses: 0, maxCombo: 0, perChar: {}, ultimates: 0, parries: 0, perfects: 0 },
    achievements: [], daily: { key: '', list: [] }, weekly: { key: '', list: [] }, title: 'Novato',
  };
}

type Listener = () => void;

export class ProfileStore {
  data: LocalProfile;
  user: PublicUser | null = null;
  private listeners = new Set<Listener>();
  /** conquistas recém-obtidas (para notificação) */
  newly: string[] = [];

  constructor() {
    this.data = this.load();
    this.refreshMissions();
  }

  private load(): LocalProfile {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return { ...fresh(), ...JSON.parse(raw) };
    } catch { /* ignore */ }
    return fresh();
  }

  save(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignore */ }
    this.listeners.forEach((l) => l());
  }

  subscribe(fn: Listener): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  get level() { return levelFromXp(this.data.xp + (this.user?.xp ?? 0)); }
  get loggedIn(): boolean { return !!this.user; }

  isUnlocked(id: string): boolean { return this.data.unlocked.includes(id) || !!this.user?.unlocked.includes(id); }

  refreshMissions(): void {
    const dk = dayKey(), wk = weekKey();
    if (this.data.daily.key !== dk) this.data.daily = { key: dk, list: makeMissions(`d${dk}`, DAILY, 3) };
    if (this.data.weekly.key !== wk) this.data.weekly = { key: wk, list: makeMissions(`w${wk}`, WEEKLY, 2) };
  }

  private award(id: string): void {
    if (this.data.achievements.includes(id)) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return;
    this.data.achievements.push(id);
    this.data.credits += a.reward;
    this.newly.push(a.name);
  }

  unlock(id: string): void { if (!this.data.unlocked.includes(id)) this.data.unlocked.push(id); }

  buySkin(charId: string, skin: number, price: number): boolean {
    const key = `skin:${charId}:${skin}`;
    if (this.isUnlocked(key)) return true;
    if (this.data.credits < price) return false;
    this.data.credits -= price;
    this.unlock(key);
    this.save();
    return true;
  }

  claim(m: Mission): void {
    if (m.claimed || m.progress < m.goal) return;
    m.claimed = true;
    this.data.credits += m.reward;
    this.data.xp += Math.round(m.reward / 2);
    this.save();
  }

  /** Registra o resultado de uma luta (offline). Retorna o XP ganho. */
  recordFight(s: SimState, me: 0 | 1, loadouts: [FighterLoadout, FighterLoadout], mode: string, difficulty?: Difficulty, score?: number): number {
    const d = this.data;
    this.refreshMissions();
    const won = s.winner === me;
    const draw = s.winner === 2;
    const st = s.fighters[me].stats;
    const charKey = loadouts[me].kind === 'roster' ? loadouts[me].id : 'custom';
    d.stats.fights++;
    if (won) d.stats.wins++; else if (!draw) d.stats.losses++;
    d.stats.maxCombo = Math.max(d.stats.maxCombo, st.maxCombo);
    d.stats.ultimates += st.ultimates;
    d.stats.parries += st.parries;
    const pc = (d.stats.perChar[charKey] ??= { played: 0, wins: 0 });
    pc.played++;
    if (won) pc.wins++;
    const perfect = won && s.roundWinReason === 'perfect';
    if (perfect) d.stats.perfects++;
    const name = (l: FighterLoadout) => (l.kind === 'roster' ? ROSTER.find((r) => r.id === l.id)?.name ?? l.id : l.character.name);
    d.history.unshift({ date: new Date().toISOString(), mode, me: name(loadouts[me]), opponent: name(loadouts[1 - me]), result: won ? 'vitória' : draw ? 'empate' : 'derrota', difficulty, score });
    d.history = d.history.slice(0, 60);
    const xp = xpForFight(won, difficulty ?? 'normal', mode === 'online');
    d.xp += xp;
    d.credits += won ? 40 : 12;
    for (const m of [...d.daily.list, ...d.weekly.list]) {
      if (m.claimed) continue;
      if (m.kind === 'wins' && won) m.progress++;
      if (m.kind === 'fights') m.progress++;
      if (m.kind === 'combo') m.progress = Math.max(m.progress, st.maxCombo);
      if (m.kind === 'ultimates') m.progress += st.ultimates;
      if (m.kind === 'parries') m.progress += st.parries;
      if (m.kind === 'perfect' && perfect) m.progress++;
      if (m.kind === 'char' && won && m.param === charKey) m.progress++;
      if (m.kind === 'online' && mode === 'online') m.progress++;
      m.progress = Math.min(m.goal, m.progress);
    }
    if (won) this.award('first_win');
    if (perfect) this.award('perfect');
    if (st.maxCombo >= 10) this.award('combo10');
    if (won && difficulty === 'especialista') this.award('expert');
    if (d.stats.wins >= 50) this.award('wins50');
    if (won && mode === 'online') this.award('online_win');
    if (d.stats.parries >= 10) this.award('parry10');
    if (d.stats.ultimates >= 10) this.award('ultimate10');
    if (ROSTER.filter((r) => !r.boss).every((r) => d.stats.perChar[r.id]?.played)) this.award('all_chars');
    const lv = this.level.level;
    d.title = TITLES[Math.min(TITLES.length - 1, Math.floor(lv / 8))];
    this.save();
    return xp;
  }

  arcadeCleared(charKey: string, reward?: { xp: number; credits: number }): void {
    this.award('arcade_clear');
    if (reward && !this.user) { this.data.xp += reward.xp; this.data.credits += reward.credits; }
    this.unlock('nullis');
    if (charKey !== 'custom') this.unlock(`skin:${charKey}:2`);
    this.save();
  }

  // ---------------------------------------------------------------- personagens criados
  saveCharacter(c: CustomCharacter): CustomCharacter {
    const v = validateCustomCharacter(c);
    const id = c.id ?? `local-${Date.now().toString(36)}`;
    const ch = { ...v, id };
    const i = this.data.characters.findIndex((x) => x.id === id);
    if (i >= 0) this.data.characters[i] = ch; else this.data.characters.unshift(ch);
    this.award('creator');
    this.save();
    if (this.user) void this.pushCharacter(ch);
    return ch;
  }

  deleteCharacter(id: string): void {
    this.data.characters = this.data.characters.filter((c) => c.id !== id);
    this.save();
    if (this.user && !id.startsWith('local-')) void api(`/characters/${id}`, { method: 'DELETE' }).catch(() => undefined);
  }

  private async pushCharacter(ch: CustomCharacter): Promise<void> {
    try {
      const remote = ch.id && !ch.id.startsWith('local-');
      const r = await api<{ character: CustomCharacter }>(remote ? `/characters/${ch.id}` : '/characters', { method: remote ? 'PUT' : 'POST', body: { character: ch } });
      const i = this.data.characters.findIndex((x) => x.id === ch.id);
      if (i >= 0) { this.data.characters[i] = r.character; this.save(); }
    } catch { /* fica salvo localmente */ }
  }

  // ---------------------------------------------------------------- conta
  async restoreSession(): Promise<void> {
    if (!getToken()) return;
    try {
      const r = await api<{ user: PublicUser }>('/auth/me');
      this.user = r.user;
      await this.syncCharacters();
      this.save();
    } catch { this.user = null; }
  }

  async login(username: string, password: string, register: boolean): Promise<void> {
    const r = await api<{ token: string; user: PublicUser }>(register ? '/auth/register' : '/auth/login', { body: { username, password }, auth: false });
    setToken(r.token);
    this.user = r.user;
    await this.syncCharacters();
    this.save();
  }

  logout(): void { setToken(null); this.user = null; this.save(); }

  private async syncCharacters(): Promise<void> {
    try {
      const r = await api<{ characters: CustomCharacter[] }>('/characters');
      const locals = this.data.characters.filter((c) => c.id?.startsWith('local-'));
      this.data.characters = [...r.characters, ...locals];
      for (const l of locals) void this.pushCharacter(l);
    } catch { /* offline */ }
  }

  async reportArcade(character: string, difficulty: Difficulty, cleared: boolean, score: number, stages: number): Promise<void> {
    if (!this.user) return;
    try {
      const r = await api<{ user: PublicUser }>('/progress/arcade', { body: { character, difficulty, cleared, score: Math.min(2_000_000, Math.round(score)), stages } });
      if (r.user) this.user = r.user;
      this.save();
    } catch { /* sem conexão */ }
  }

  async refreshUser(): Promise<void> {
    if (!this.user) return;
    try { const r = await api<{ user: PublicUser }>('/auth/me'); this.user = r.user; this.save(); } catch { /* ignore */ }
  }
}

export const profile = new ProfileStore();
