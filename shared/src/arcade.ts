import { ARENAS } from './arenas';
import { ROSTER } from './characters/roster';
import type { Difficulty } from './types';

export interface ArcadeStage {
  index: number;
  opponentId: string;
  arenaId: string;
  difficulty: Difficulty;
  boss: boolean;
  rival: boolean;
}

const ORDER: Difficulty[] = ['muito_facil', 'facil', 'normal', 'dificil', 'extremo', 'especialista'];

/** Gera a escada do Arcade: 5 adversários do elenco + chefe final, com dificuldade progressiva. */
export function buildArcadeLadder(playerRosterId: string | null, base: Difficulty, seed: number): ArcadeStage[] {
  let x = seed >>> 0 || 1;
  const rnd = () => { x = (x * 1103515245 + 12345) >>> 0; return x / 4294967296; };
  const player = playerRosterId ? ROSTER.find((r) => r.id === playerRosterId) : undefined;
  const pool = ROSTER.filter((r) => !r.boss && r.id !== playerRosterId);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  // o rival do personagem é sempre a penúltima luta
  if (player?.rival) {
    const ri = pool.findIndex((p) => p.id === player.rival);
    if (ri >= 0) { const [r] = pool.splice(ri, 1); pool.push(r); }
  }
  const picks = pool.slice(-5);
  const bi = ORDER.indexOf(base);
  const stages: ArcadeStage[] = picks.map((c, i) => ({
    index: i,
    opponentId: c.id,
    arenaId: c.homeArena || ARENAS[i % ARENAS.length].id,
    difficulty: ORDER[Math.min(ORDER.length - 1, bi + (i >= 3 ? 1 : 0))],
    boss: false,
    rival: c.id === player?.rival,
  }));
  const boss = ROSTER.find((r) => r.boss)!;
  stages.push({ index: stages.length, opponentId: boss.id, arenaId: 'vazio', difficulty: ORDER[Math.min(ORDER.length - 1, bi + 1)], boss: true, rival: false });
  return stages;
}

export interface ArcadeReward { xp: number; credits: number; unlock?: string }

export function arcadeRewards(cleared: boolean, difficulty: Difficulty, totalScore: number): ArcadeReward {
  const mul = ({ muito_facil: 0.7, facil: 1, normal: 1.4, dificil: 2, extremo: 3, especialista: 4 } as Record<Difficulty, number>)[difficulty];
  return {
    xp: Math.round((cleared ? 800 : 150) * mul + totalScore / 500),
    credits: Math.round((cleared ? 500 : 80) * mul),
    unlock: cleared ? 'nullis' : undefined,
  };
}
