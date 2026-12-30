import type { Difficulty, FighterStats, SimState } from './types';

/** Pontuação de uma luta (Arcade). */
export interface FightScore {
  victory: number;
  time: number;
  health: number;
  combo: number;
  technique: number;
  perfect: number;
  difficulty: number;
  total: number;
}

const DIFF_MUL: Record<Difficulty, number> = { muito_facil: 0.6, facil: 0.8, normal: 1, dificil: 1.35, extremo: 1.8, especialista: 2.3 };

export function scoreFight(s: SimState, playerIdx: 0 | 1, difficulty: Difficulty): FightScore {
  const me = s.fighters[playerIdx];
  const won = s.winner === playerIdx;
  const st: FighterStats = me.stats;
  const victory = won ? 10000 : 0;
  const time = won ? Math.round((s.timer / 60) * 50) : 0;
  const health = won ? Math.round((me.hp / me.maxHp) * 6000) : 0;
  const combo = st.maxCombo * 400;
  const technique = st.counterHits * 300 + st.parries * 500 + st.ultimates * 800;
  const perfect = s.roundWinReason === 'perfect' && won ? 8000 : 0;
  const base = victory + time + health + combo + technique + perfect;
  const mul = DIFF_MUL[difficulty];
  return { victory, time, health, combo, technique, perfect, difficulty: Math.round(base * (mul - 1)), total: Math.round(base * mul) };
}

/** XP e nível */
export function xpForFight(won: boolean, difficulty: Difficulty, online: boolean): number {
  const base = won ? 120 : 40;
  return Math.round(base * DIFF_MUL[difficulty] * (online ? 1.5 : 1));
}

export function levelFromXp(xp: number): { level: number; current: number; next: number } {
  let level = 1;
  let need = 300;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= need && level < 99) { rest -= need; level++; need = Math.round(need * 1.15); }
  return { level, current: rest, next: need };
}

/** ELO para o futuro modo ranqueado (já usado no matchmaking). */
export function eloUpdate(ra: number, rb: number, scoreA: 0 | 0.5 | 1, k = 32): [number, number] {
  const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
  const na = Math.round(ra + k * (scoreA - ea));
  const nb = Math.round(rb + k * ((1 - scoreA) - (1 - ea)));
  return [na, nb];
}

export const RANK_TIERS = [
  { min: 0, name: 'Bronze' },
  { min: 1100, name: 'Prata' },
  { min: 1250, name: 'Ouro' },
  { min: 1400, name: 'Platina' },
  { min: 1550, name: 'Diamante' },
  { min: 1700, name: 'Zero' },
];

export function rankName(rating: number): string {
  let n = RANK_TIERS[0].name;
  for (const t of RANK_TIERS) if (rating >= t.min) n = t.name;
  return n;
}
