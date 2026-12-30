import { DEFAULT_ROUND_SECONDS, DEFAULT_ROUNDS_TO_WIN, ENERGY_MAX, SIM_FPS } from '../constants';
import type { FighterDef, FighterState, MatchConfig, SimState } from '../types';

export function createFighter(idx: 0 | 1, def: FighterDef): FighterState {
  return {
    idx,
    key: def.key,
    x: idx === 0 ? -2.2 : 2.2, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    facing: idx === 0 ? 1 : -1,
    hp: def.stats.hp,
    maxHp: def.stats.hp,
    energy: 0,
    guard: def.stats.guardMax,
    state: 'intro',
    stateFrame: 0,
    moveId: null,
    moveFrame: 0,
    moveHit: false,
    moveBlocked: false,
    hitGroups: 0,
    stun: 0,
    crouching: false,
    grounded: true,
    juggle: 0,
    invuln: 0,
    armorHits: 0,
    comboTaken: 0,
    comboDamageTaken: 0,
    comboDealt: 0,
    cooldowns: [0, 0, 0],
    prevInput: 0,
    buffer: [0, 0, 0, 0, 0, 0, 0],
    lastForwardTap: -100,
    lastBackTap: -100,
    lastBlockPress: -100,
    dodgeCooldown: 0,
    landLag: 0,
    shieldHp: 0,
    shieldTime: 0,
    hasteTime: 0,
    powerTime: 0,
    counterHitFlash: 0,
    ko: false,
    wins: 0,
    stats: { damageDealt: 0, hitsLanded: 0, maxCombo: 0, blocks: 0, parries: 0, specials: 0, ultimates: 0, counterHits: 0 },
    heldBy: -1,
    dodgeDir: 0,
    helpless: false,
    knockdownPending: false,
    airJumpsUsed: 0,
    airDashUsed: 0,
    chargeFrames: 0,
    awakened: 0,
    awakenUsed: false,
    lastTechPress: -100,
    slowTime: 0,
    throwDir: 1,
    perfectDodgeKey: -1,
    airGuard: false,
  };
}

export function normalizeConfig(c: Partial<MatchConfig>): MatchConfig {
  return {
    roundSeconds: Math.min(300, Math.max(30, Math.round(c.roundSeconds ?? DEFAULT_ROUND_SECONDS))),
    roundsToWin: Math.min(3, Math.max(1, Math.round(c.roundsToWin ?? DEFAULT_ROUNDS_TO_WIN))),
    arenaId: c.arenaId ?? 'neo-kyoto',
    infiniteTime: c.infiniteTime ?? false,
  };
}

export function createSimState(config: Partial<MatchConfig>, defs: [FighterDef, FighterDef], seed = 1): SimState {
  const cfg = normalizeConfig(config);
  return {
    frame: 0,
    phase: 'intro',
    phaseFrame: 0,
    round: 1,
    timer: cfg.roundSeconds * SIM_FPS,
    hitstop: 0,
    superFreeze: 0,
    superOwner: -1,
    cinematic: null,
    fighters: [createFighter(0, defs[0]), createFighter(1, defs[1])],
    projectiles: [],
    nextProjectileId: 1,
    rng: (seed >>> 0) || 1,
    winner: -1,
    roundWinners: [],
    roundWinReason: null,
    config: cfg,
    over: false,
  };
}

/** Reinicia os lutadores para um novo round mantendo vitórias, energia e estatísticas. */
export function resetForRound(s: SimState, defs: [FighterDef, FighterDef]): void {
  s.fighters = s.fighters.map((f, i) => {
    const n = createFighter(i as 0 | 1, defs[i]);
    n.wins = f.wins;
    n.energy = Math.min(ENERGY_MAX, f.energy);
    n.stats = f.stats;
    return n;
  }) as [FighterState, FighterState];
  s.projectiles = [];
  s.timer = s.config.roundSeconds * SIM_FPS;
  s.hitstop = 0;
  s.superFreeze = 0;
  s.superOwner = -1;
  s.cinematic = null;
}

/** Cópia profunda rápida do estado (usada para predição/reconciliação online e para a IA). */
export function cloneState(s: SimState): SimState {
  return {
    ...s,
    cinematic: s.cinematic ? { ...s.cinematic } : null,
    fighters: [cloneFighter(s.fighters[0]), cloneFighter(s.fighters[1])],
    projectiles: s.projectiles.map((p) => ({ ...p })),
    roundWinners: [...s.roundWinners],
    config: { ...s.config },
  };
}

function cloneFighter(f: FighterState): FighterState {
  return { ...f, cooldowns: [...f.cooldowns] as [number, number, number], buffer: [...f.buffer], stats: { ...f.stats } };
}

/** PRNG determinístico (mulberry32) cujo estado vive dentro do SimState. */
export function rand(s: SimState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
