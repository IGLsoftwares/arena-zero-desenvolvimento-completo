import type { ClassId, Element, MoveDef, ProjectileDef } from '../types';

/**
 * Arquétipos de habilidades especiais e golpes supremos.
 * Cada personagem do elenco usa estes construtores com nomes, números e efeitos próprios;
 * o criador de personagens usa a biblioteca ABILITY_LIBRARY.
 */
export interface AbilityBuild {
  move: MoveDef;
  /** golpes auxiliares (ex.: contra-ataque disparado pela postura) */
  extra?: MoveDef[];
}

interface Common {
  id: string;
  name: string;
  element: Element;
  description?: string;
  damage?: number;
  cost?: number;
  cooldown?: number;
  vfx?: string;
  anim?: string;
  sfx?: string;
}

const spec = (c: Common, m: Omit<MoveDef, 'id' | 'name' | 'element' | 'type' | 'interruptible'> & Partial<Pick<MoveDef, 'type' | 'interruptible'>>): MoveDef => ({
  id: c.id,
  name: c.name,
  element: c.element,
  description: c.description,
  type: 'special',
  interruptible: true,
  vfx: c.vfx,
  sfx: c.sfx,
  ...m,
});

const proj = (p: Partial<ProjectileDef> & Pick<ProjectileDef, 'behavior' | 'damage'>): ProjectileDef => ({
  speed: 0.16, life: 90, w: 0.5, h: 0.5, d: 0.6, ox: 0.8, oy: 1.25,
  hitstun: 18, blockstun: 14, knockback: 0.08, chip: 6, hitstop: 7, level: 'mid',
  ...p,
});

// ---------------------------------------------------------------- especiais

export function projectile(c: Common & { speed?: number; size?: number }): AbilityBuild {
  const size = c.size ?? 1;
  return { move: spec(c, {
    startup: 13, active: 1, recovery: 24, damage: 0, hitstun: 0, blockstun: 0, knockback: 0,
    level: 'mid', hitboxes: [], energyCost: c.cost ?? 15, cooldown: c.cooldown ?? 48, anim: c.anim ?? 'castForward',
    airOk: false, cancel: ['ultimate'],
    projectile: { frame: 13, ...proj({ behavior: 'linear', damage: c.damage ?? 82, speed: c.speed ?? 0.16, w: 0.5 * size, h: 0.5 * size, scale: size, vfx: c.vfx ?? 'orb' }) },
  }) };
}

export function kunaiSpread(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 9, active: 1, recovery: 20, damage: 0, hitstun: 0, blockstun: 0, knockback: 0,
    level: 'mid', hitboxes: [], energyCost: c.cost ?? 15, cooldown: c.cooldown ?? 40, anim: c.anim ?? 'throwKunai', airOk: true,
    projectile: { frame: 9, ...proj({ behavior: 'linear', damage: c.damage ?? 34, speed: 0.26, life: 46, w: 0.45, h: 0.18, d: 0.25, count: 3, spreadZ: 0.75, hitstun: 14, blockstun: 9, knockback: 0.03, chip: 2, scale: 0.6, vfx: c.vfx ?? 'kunai' }) },
  }) };
}

export function meteorArc(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 16, active: 1, recovery: 24, damage: 0, hitstun: 0, blockstun: 0, knockback: 0,
    level: 'overhead', hitboxes: [], energyCost: c.cost ?? 18, cooldown: c.cooldown ?? 60, anim: c.anim ?? 'castUp',
    projectile: { frame: 16, ...proj({ behavior: 'arc', damage: c.damage ?? 95, speed: 0.105, vy: 0.17, gravity: -0.0072, life: 120, w: 0.7, h: 0.7, d: 0.8, oy: 1.8, level: 'overhead', knockdown: true, launch: 0.1, scale: 1.25, vfx: c.vfx ?? 'meteor' }) },
  }) };
}

export function groundWave(c: Common & { low?: boolean; speed?: number }): AbilityBuild {
  return { move: spec(c, {
    startup: 14, active: 1, recovery: 23, damage: 0, hitstun: 0, blockstun: 0, knockback: 0,
    level: c.low ? 'low' : 'mid', hitboxes: [], energyCost: c.cost ?? 15, cooldown: c.cooldown ?? 50, anim: c.anim ?? 'slashWave',
    projectile: { frame: 14, ...proj({ behavior: 'ground', damage: c.damage ?? 80, speed: c.speed ?? 0.15, life: 70, w: 0.6, h: 1.1, d: 0.9, oy: 0.55, ox: 0.9, level: c.low ? 'low' : 'mid', scale: 1, vfx: c.vfx ?? 'wave' }) },
  }) };
}

export function pillar(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 15, active: 1, recovery: 26, damage: 0, hitstun: 0, blockstun: 0, knockback: 0,
    level: 'mid', hitboxes: [], energyCost: c.cost ?? 22, cooldown: c.cooldown ?? 100, anim: c.anim ?? 'castGround',
    projectile: { frame: 15, ...proj({ behavior: 'pillar', damage: c.damage ?? 108, speed: 0, life: 46, delay: 24, w: 1.0, h: 2.8, d: 1.25, oy: 1.4, ox: 0, launch: 0.21, knockdown: true, hitstun: 30, blockstun: 16, scale: 1, vfx: c.vfx ?? 'pillar' }) },
  }) };
}

export function risingStrike(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 4, active: 9, recovery: 26, damage: c.damage ?? 112, hitstun: 30, blockstun: 16, knockback: 0.04, launch: 0.22, knockdown: true,
    hitstop: 11, level: 'mid', invuln: [1, 7],
    hitboxes: [
      { x: 0.55, y: 1.1, w: 0.75, h: 1.0, d: 0.7, start: 5, end: 7, group: 0 },
      { x: 0.45, y: 1.9, w: 0.7, h: 1.2, d: 0.7, start: 8, end: 13, group: 0 },
    ],
    motion: [{ frame: 5, vx: 0.035, vy: 0.17 }],
    energyCost: c.cost ?? 20, cooldown: c.cooldown ?? 30, anim: c.anim ?? 'uppercut', vfx: c.vfx ?? 'risingTrail', cancel: ['ultimate'],
    landingLag: 10,
  }) };
}

export function dashStrike(c: Common & { hits?: number }): AbilityBuild {
  const hits = c.hits ?? 3;
  const hb = Array.from({ length: hits }, (_, i) => ({ x: 0.75, y: 1.05, w: 0.85, h: 0.9, d: 0.7, start: 10 + i * 4, end: 12 + i * 4, group: i }));
  return { move: spec(c, {
    startup: 9, active: hits * 4 + 1, recovery: 20, damage: Math.round((c.damage ?? 120) / hits), hitstun: 18, blockstun: 10, knockback: 0.02,
    hitstop: 5, level: 'mid', hitboxes: hb,
    motion: [{ frame: 9, vx: 0.27, until: 9 + hits * 4 }, { frame: 10 + hits * 4, vx: 0.04 }],
    energyCost: c.cost ?? 20, cooldown: c.cooldown ?? 36, anim: c.anim ?? 'dashPunch', vfx: c.vfx ?? 'dashTrail', cancel: ['ultimate'],
  }) };
}

export function teleportStrike(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 15, active: 4, recovery: 18, damage: c.damage ?? 92, hitstun: 22, blockstun: 12, knockback: 0.09,
    hitstop: 9, level: 'overhead', invuln: [1, 15], teleport: { frame: 12, behind: true, distance: 0.95 },
    hitboxes: [{ x: 0.72, y: 1.1, w: 0.8, h: 1.0, d: 0.75, start: 16, end: 19 }],
    energyCost: c.cost ?? 22, cooldown: c.cooldown ?? 60, anim: c.anim ?? 'teleportStrike', vfx: c.vfx ?? 'teleport', cancel: ['ultimate'],
  }) };
}

export function teleportEscape(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 10, active: 1, recovery: 12, damage: 0, hitstun: 0, blockstun: 0, knockback: 0,
    level: 'mid', invuln: [1, 14], teleport: { frame: 9, behind: true, distance: 2.2 },
    hitboxes: [], energyCost: c.cost ?? 12, cooldown: c.cooldown ?? 70, anim: c.anim ?? 'teleport', vfx: c.vfx ?? 'teleport',
  }) };
}

export function diveKick(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 15, active: 14, recovery: 14, damage: c.damage ?? 90, hitstun: 22, blockstun: 13, knockback: 0.09, hitstop: 9,
    level: 'overhead',
    motion: [{ frame: 2, vy: 0.2, vx: 0.04 }, { frame: 15, vy: -0.24, vx: 0.2, until: 28 }],
    hitboxes: [{ x: 0.55, y: 0.35, w: 0.75, h: 0.7, d: 0.7, start: 16, end: 29 }],
    energyCost: c.cost ?? 18, cooldown: c.cooldown ?? 40, anim: c.anim ?? 'diveKick', vfx: c.vfx ?? 'diveTrail', landingLag: 12,
  }) };
}

export function areaBurst(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 10, active: 6, recovery: 24, damage: c.damage ?? 88, hitstun: 26, blockstun: 16, knockback: 0.16, launch: 0.12, knockdown: true,
    hitstop: 11, level: 'mid', invuln: [1, 11], chip: 9,
    hitboxes: [{ x: 0, y: 1.1, w: 2.8, h: 2.3, d: 2.6, start: 11, end: 16 }],
    energyCost: c.cost ?? 25, cooldown: c.cooldown ?? 90, anim: c.anim ?? 'burst', vfx: c.vfx ?? 'burst', cancel: ['ultimate'],
  }) };
}

export function counterStance(c: Common): AbilityBuild {
  const followUp: MoveDef = {
    id: `${c.id}_f`, name: `${c.name} — Revide`, type: 'special', slot: 'FOLLOWUP', element: c.element,
    startup: 2, active: 5, recovery: 18, damage: c.damage ?? 125, hitstun: 30, blockstun: 16, knockback: 0.08, launch: 0.2, knockdown: true,
    hitstop: 13, level: 'mid', invuln: [1, 8], tracking: true,
    hitboxes: [{ x: 0.85, y: 1.1, w: 1.2, h: 1.4, d: 1.4, start: 3, end: 7 }],
    anim: 'counterStrike', vfx: c.vfx ?? 'counterFlash', interruptible: false,
  };
  return {
    move: spec(c, {
      startup: 1, active: 22, recovery: 20, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid',
      hitboxes: [], counterStance: { start: 2, end: 22, followUp: followUp.id },
      energyCost: c.cost ?? 15, cooldown: c.cooldown ?? 70, anim: c.anim ?? 'counterStance', vfx: 'counterReady',
    }),
    extra: [followUp],
  };
}

export function buffMove(c: Common & { kind: 'shield' | 'haste' | 'power'; amount: number; duration?: number }): AbilityBuild {
  return { move: spec(c, {
    startup: 10, active: 1, recovery: 16, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid',
    hitboxes: [], armor: c.kind === 'shield' ? [2, 12] : undefined,
    buff: { frame: 10, kind: c.kind, duration: c.duration ?? 360, amount: c.amount },
    energyCost: c.cost ?? 25, cooldown: c.cooldown ?? 300, anim: c.anim ?? 'powerUp', vfx: c.vfx ?? `buff_${c.kind}`,
  }) };
}

export function armoredCharge(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 12, active: 12, recovery: 20, damage: c.damage ?? 102, hitstun: 26, blockstun: 16, knockback: 0.2, launch: 0.12, knockdown: true,
    hitstop: 12, level: 'mid', armor: [3, 24], chip: 8,
    motion: [{ frame: 12, vx: 0.23, until: 23 }, { frame: 24, vx: 0.02 }],
    hitboxes: [{ x: 0.7, y: 1.05, w: 0.9, h: 1.3, d: 0.9, start: 13, end: 24 }],
    energyCost: c.cost ?? 20, cooldown: c.cooldown ?? 45, anim: c.anim ?? 'shoulderCharge', vfx: c.vfx ?? 'chargeTrail', cancel: ['ultimate'],
  }) };
}

export function summonCharge(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 14, active: 1, recovery: 22, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid', hitboxes: [],
    energyCost: c.cost ?? 18, cooldown: c.cooldown ?? 70, anim: c.anim ?? 'summon',
    projectile: { frame: 14, ...proj({ behavior: 'ground', damage: c.damage ?? 32, speed: 0.13, life: 85, w: 1.1, h: 1.0, d: 0.9, ox: -0.3, oy: 0.55, hits: 3, hitInterval: 9, hitstun: 16, blockstun: 10, knockback: 0.05, chip: 3, scale: 1.2, vfx: c.vfx ?? 'spiritBeast' }) },
  }) };
}

export function turret(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 16, active: 1, recovery: 18, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid', hitboxes: [],
    energyCost: c.cost ?? 25, cooldown: c.cooldown ?? 320, anim: c.anim ?? 'summon',
    projectile: {
      frame: 16, ...proj({ behavior: 'turret', damage: 0, speed: 0, life: 380, w: 0.1, h: 0.1, d: 0.1, ox: -0.6, oy: 2.0, fireInterval: 55, scale: 1, vfx: c.vfx ?? 'lanternSpirit',
        child: proj({ behavior: 'linear', damage: c.damage ?? 38, speed: 0.15, life: 80, w: 0.36, h: 0.36, d: 0.5, ox: 0, oy: 0, hitstun: 16, blockstun: 10, knockback: 0.05, chip: 3, scale: 0.6, vfx: 'wisp' }),
      }),
    },
  }) };
}

export function orbitShield(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 12, active: 1, recovery: 16, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid', hitboxes: [],
    energyCost: c.cost ?? 20, cooldown: c.cooldown ?? 300, anim: c.anim ?? 'castUp',
    projectile: { frame: 12, ...proj({ behavior: 'orbit', damage: c.damage ?? 36, speed: 0, life: 320, w: 1.7, h: 1.8, d: 1.7, ox: 0, oy: 1.0, hits: 3, hitInterval: 30, absorbs: true, hitstun: 16, blockstun: 10, knockback: 0.12, chip: 3, scale: 1, vfx: c.vfx ?? 'orbitOrbs' }) },
  }) };
}

export function beamSpecial(c: Common): AbilityBuild {
  return { move: spec(c, {
    startup: 18, active: 30, recovery: 24, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid', hitboxes: [],
    energyCost: c.cost ?? 30, cooldown: c.cooldown ?? 130, anim: c.anim ?? 'beamCast',
    projectile: { frame: 18, ...proj({ behavior: 'beam', damage: c.damage ?? 22, speed: 0, life: 30, w: 5.2, h: 0.55, d: 0.6, ox: 3.0, oy: 1.3, hits: 5, hitInterval: 6, hitstun: 14, blockstun: 8, knockback: 0.02, chip: 3, hitstop: 3, scale: 1, vfx: c.vfx ?? 'beam' }) },
  }) };
}

/** Agarrão especial (não pode ser escapado), de alcance maior que o arremesso normal. */
export function commandGrab(c: Common & { range?: number }): AbilityBuild {
  return { move: spec(c, {
    type: 'throw', startup: 7, active: 4, recovery: 32, damage: c.damage ?? 175, hitstun: 0, blockstun: 0, knockback: 0.14, knockdown: true,
    level: 'unblockable', throwRange: c.range ?? 1.55, noTech: true, motion: [{ frame: 3, vx: 0.08 }],
    hitboxes: [{ x: 0.7, y: 1.0, w: 0.9, h: 1.2, d: 0.8, start: 8, end: 11 }],
    energyCost: c.cost ?? 25, cooldown: c.cooldown ?? 70, anim: c.anim ?? 'throw', vfx: c.vfx ?? 'grabFlash',
  }) };
}

// ---------------------------------------------------------------- supremos

interface UltCommon extends Common { hits?: number; finalDamage?: number; perHit?: number }

export function ultRush(c: UltCommon): AbilityBuild {
  return { move: spec(c, {
    type: 'ultimate', interruptible: false,
    startup: 8, active: 14, recovery: 42, damage: 40, hitstun: 30, blockstun: 22, knockback: 0.05, hitstop: 4, level: 'mid', chip: 12,
    invuln: [1, 22], motion: [{ frame: 8, vx: 0.3, until: 21 }, { frame: 22, vx: 0 }],
    hitboxes: [{ x: 0.65, y: 1.1, w: 0.9, h: 1.3, d: 0.9, start: 9, end: 22 }],
    cinematic: { hits: c.hits ?? 8, interval: 9, damagePerHit: c.perHit ?? 22, finalDamage: c.finalDamage ?? 150, finalLaunch: 0.24, duration: 118, style: 'rush' },
    energyCost: 100, anim: c.anim ?? 'ultRush', vfx: c.vfx ?? 'ultAura',
  }) };
}

export function ultSlash(c: UltCommon): AbilityBuild {
  return { move: spec(c, {
    type: 'ultimate', interruptible: false,
    startup: 14, active: 5, recovery: 48, damage: 40, hitstun: 30, blockstun: 24, knockback: 0.05, hitstop: 4, level: 'mid', chip: 16, tracking: true,
    invuln: [1, 20],
    hitboxes: [{ x: 3.4, y: 1.1, w: 6.8, h: 1.8, d: 1.6, start: 15, end: 19 }],
    cinematic: { hits: c.hits ?? 6, interval: 9, damagePerHit: c.perHit ?? 26, finalDamage: c.finalDamage ?? 175, finalLaunch: 0.2, duration: 104, style: 'slash' },
    energyCost: 100, anim: c.anim ?? 'ultSlash', vfx: c.vfx ?? 'ultAura',
  }) };
}

export function ultSlam(c: UltCommon): AbilityBuild {
  return { move: spec(c, {
    type: 'ultimate', interruptible: false,
    startup: 16, active: 8, recovery: 44, damage: 40, hitstun: 30, blockstun: 24, knockback: 0.06, hitstop: 5, level: 'mid', chip: 16,
    invuln: [1, 24], motion: [{ frame: 4, vy: 0.16, vx: 0.08 }],
    hitboxes: [{ x: 0.9, y: 0.9, w: 4.2, h: 2.0, d: 3.0, start: 17, end: 24 }],
    cinematic: { hits: c.hits ?? 4, interval: 13, damagePerHit: c.perHit ?? 32, finalDamage: c.finalDamage ?? 170, finalLaunch: 0.26, duration: 100, style: 'slam' },
    energyCost: 100, anim: c.anim ?? 'ultSlam', vfx: c.vfx ?? 'ultAura', landingLag: 0,
  }) };
}

export function ultBeam(c: UltCommon): AbilityBuild {
  return { move: spec(c, {
    type: 'ultimate', interruptible: false,
    startup: 22, active: 70, recovery: 40, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid',
    invuln: [1, 30], hitboxes: [],
    projectile: { frame: 22, ...proj({ behavior: 'beam', damage: c.perHit ?? 27, speed: 0, life: 70, w: 15, h: 1.5, d: 1.7, ox: 7.9, oy: 1.25, hits: c.hits ?? 12, hitInterval: 5, hitstun: 16, blockstun: 9, knockback: 0.012, chip: 4, hitstop: 2, scale: 2.2, vfx: c.vfx ?? 'ultBeam' }) },
    energyCost: 100, anim: c.anim ?? 'ultBeam',
  }) };
}

export function ultRain(c: UltCommon): AbilityBuild {
  return { move: spec(c, {
    type: 'ultimate', interruptible: false,
    startup: 20, active: 1, recovery: 50, damage: 0, hitstun: 0, blockstun: 0, knockback: 0, level: 'mid',
    invuln: [1, 30], hitboxes: [],
    projectile: { frame: 20, ...proj({ behavior: 'rain', damage: c.perHit ?? 46, speed: 0, life: 70, w: 0.9, h: 0.9, d: 1.4, ox: 0, oy: 7, count: c.hits ?? 8, hitstun: 22, blockstun: 12, knockback: 0.04, launch: 0.1, chip: 6, hitstop: 4, scale: 1.4, vfx: c.vfx ?? 'rainStar' }) },
    energyCost: 100, anim: c.anim ?? 'ultRain',
  }) };
}

// ---------------------------------------------------------------- biblioteca do criador

export interface AbilityLibraryEntry {
  id: string;
  name: string;
  description: string;
  category: 'projetil' | 'elemental' | 'investida' | 'teleporte' | 'espada' | 'invocacao' | 'escudo' | 'explosao' | 'area' | 'contra' | 'suporte' | 'supremo';
  ultimate: boolean;
  cost: number;
  build: (id: string, element: Element) => AbilityBuild;
}

const L = (e: Omit<AbilityLibraryEntry, 'cost'> & { cost?: number }): AbilityLibraryEntry => ({ cost: e.ultimate ? 100 : 20, ...e });

export const ABILITY_LIBRARY: Record<string, AbilityLibraryEntry> = Object.fromEntries([
  L({ id: 'onda_energia', name: 'Onda de Energia', category: 'projetil', ultimate: false, cost: 15, description: 'Dispara uma esfera de energia em linha reta.', build: (id, element) => projectile({ id, name: 'Onda de Energia', element }) }),
  L({ id: 'esfera_arcana', name: 'Esfera Arcana', category: 'projetil', ultimate: false, cost: 15, description: 'Projétil mágico grande e lento.', build: (id, element) => projectile({ id, name: 'Esfera Arcana', element, speed: 0.12, size: 1.35, damage: 90 }) }),
  L({ id: 'kunai', name: 'Leque de Lâminas', category: 'projetil', ultimate: false, cost: 15, description: 'Três lâminas em leque que cobrem a profundidade.', build: (id, element) => kunaiSpread({ id, name: 'Leque de Lâminas', element }) }),
  L({ id: 'meteoro', name: 'Meteoro', category: 'elemental', ultimate: false, cost: 18, description: 'Projétil em arco que precisa ser defendido em pé.', build: (id, element) => meteorArc({ id, name: 'Meteoro', element }) }),
  L({ id: 'corte_onda', name: 'Corte em Onda', category: 'espada', ultimate: false, cost: 15, description: 'Uma onda cortante que percorre o chão.', build: (id, element) => groundWave({ id, name: 'Corte em Onda', element, vfx: 'slashWave' }) }),
  L({ id: 'tremor', name: 'Tremor', category: 'elemental', ultimate: false, cost: 16, description: 'Onda de choque baixa: defenda agachado.', build: (id, element) => groundWave({ id, name: 'Tremor', element, low: true, speed: 0.12, damage: 76, vfx: 'quake', anim: 'groundPound' }) }),
  L({ id: 'pilar', name: 'Pilar Elemental', category: 'elemental', ultimate: false, cost: 22, description: 'Faz um pilar irromper sob o adversário.', build: (id, element) => pillar({ id, name: 'Pilar Elemental', element }) }),
  L({ id: 'golpe_ascendente', name: 'Golpe Ascendente', category: 'investida', ultimate: false, cost: 20, description: 'Antiaéreo invulnerável no início.', build: (id, element) => risingStrike({ id, name: 'Golpe Ascendente', element }) }),
  L({ id: 'corte_ascendente', name: 'Corte Ascendente', category: 'espada', ultimate: false, cost: 20, description: 'Corte vertical que lança o adversário.', build: (id, element) => risingStrike({ id, name: 'Corte Ascendente', element, anim: 'risingSlash', damage: 118 }) }),
  L({ id: 'investida', name: 'Investida', category: 'investida', ultimate: false, cost: 20, description: 'Avanço com sequência de golpes.', build: (id, element) => dashStrike({ id, name: 'Investida', element }) }),
  L({ id: 'rajada_cortes', name: 'Rajada de Cortes', category: 'espada', ultimate: false, cost: 22, description: 'Avanço com quatro cortes rápidos.', build: (id, element) => dashStrike({ id, name: 'Rajada de Cortes', element, hits: 4, damage: 132, anim: 'dashSlash' }) }),
  L({ id: 'passo_relampago', name: 'Passo Relâmpago', category: 'teleporte', ultimate: false, cost: 22, description: 'Teleporta para trás do adversário e ataca.', build: (id, element) => teleportStrike({ id, name: 'Passo Relâmpago', element, anim: 'teleportSlash' }) }),
  L({ id: 'passo_fantasma', name: 'Passo Fantasma', category: 'teleporte', ultimate: false, cost: 20, description: 'Some nas sombras e ataca pelas costas.', build: (id, element) => teleportStrike({ id, name: 'Passo Fantasma', element, damage: 86 }) }),
  L({ id: 'teleporte', name: 'Teleporte', category: 'teleporte', ultimate: false, cost: 12, description: 'Reposiciona-se atrás do adversário, invulnerável.', build: (id, element) => teleportEscape({ id, name: 'Teleporte', element }) }),
  L({ id: 'mergulho', name: 'Mergulho', category: 'investida', ultimate: false, cost: 18, description: 'Salta e mergulha com um chute alto.', build: (id, element) => diveKick({ id, name: 'Mergulho', element }) }),
  L({ id: 'explosao_area', name: 'Explosão', category: 'explosao', ultimate: false, cost: 25, description: 'Explosão em área ao redor do corpo. Pega esquivas laterais.', build: (id, element) => areaBurst({ id, name: 'Explosão', element }) }),
  L({ id: 'selo_espiritual', name: 'Selo Espiritual', category: 'area', ultimate: false, cost: 25, description: 'Selo em área que repele adversários.', build: (id, element) => areaBurst({ id, name: 'Selo Espiritual', element, anim: 'sealBurst', vfx: 'seal', damage: 80 }) }),
  L({ id: 'agarrao_especial', name: 'Agarrão Especial', category: 'contra', ultimate: false, cost: 25, description: 'Agarrão de longo alcance que não pode ser escapado.', build: (id, element) => commandGrab({ id, name: 'Agarrão Especial', element }) }),
  L({ id: 'contra_ataque', name: 'Contra-ataque', category: 'contra', ultimate: false, cost: 15, description: 'Postura que revida golpes corpo a corpo.', build: (id, element) => counterStance({ id, name: 'Contra-ataque', element }) }),
  L({ id: 'muralha', name: 'Muralha', category: 'escudo', ultimate: false, cost: 25, description: 'Escudo que absorve até 180 de dano.', build: (id, element) => buffMove({ id, name: 'Muralha', element, kind: 'shield', amount: 180 }) }),
  L({ id: 'aceleracao', name: 'Aceleração', category: 'suporte', ultimate: false, cost: 20, description: 'Aumenta a velocidade por 6 segundos.', build: (id, element) => buffMove({ id, name: 'Aceleração', element, kind: 'haste', amount: 1.3 }) }),
  L({ id: 'fortalecer', name: 'Fortalecer', category: 'suporte', ultimate: false, cost: 20, description: 'Aumenta o dano em 20% por 6 segundos.', build: (id, element) => buffMove({ id, name: 'Fortalecer', element, kind: 'power', amount: 1.2 }) }),
  L({ id: 'carga_blindada', name: 'Carga Blindada', category: 'investida', ultimate: false, cost: 20, description: 'Avanço com armadura que derruba.', build: (id, element) => armoredCharge({ id, name: 'Carga Blindada', element }) }),
  L({ id: 'espirito_lobo', name: 'Espírito Lobo', category: 'invocacao', ultimate: false, cost: 18, description: 'Invoca um espírito que corre pelo chão.', build: (id, element) => summonCharge({ id, name: 'Espírito Lobo', element }) }),
  L({ id: 'lanterna_vigia', name: 'Sentinela', category: 'invocacao', ultimate: false, cost: 25, description: 'Invoca uma sentinela que dispara sozinha.', build: (id, element) => turret({ id, name: 'Sentinela', element }) }),
  L({ id: 'orbes_protetores', name: 'Orbes Protetores', category: 'escudo', ultimate: false, cost: 20, description: 'Orbes que absorvem projéteis e ferem de perto.', build: (id, element) => orbitShield({ id, name: 'Orbes Protetores', element }) }),
  L({ id: 'raio_arcano', name: 'Raio Contínuo', category: 'projetil', ultimate: false, cost: 30, description: 'Raio de médio alcance com vários acertos.', build: (id, element) => beamSpecial({ id, name: 'Raio Contínuo', element }) }),
  L({ id: 'ult_rajada', name: 'Rajada Suprema', category: 'supremo', ultimate: true, description: 'Avanço que prende o adversário em uma sequência cinematográfica.', build: (id, element) => ultRush({ id, name: 'Rajada Suprema', element }) }),
  L({ id: 'ult_corte', name: 'Corte do Horizonte', category: 'supremo', ultimate: true, description: 'Corte gigante de longo alcance que acompanha a esquiva.', build: (id, element) => ultSlash({ id, name: 'Corte do Horizonte', element }) }),
  L({ id: 'ult_impacto', name: 'Impacto Titânico', category: 'supremo', ultimate: true, description: 'Salto e impacto em área com sequência devastadora.', build: (id, element) => ultSlam({ id, name: 'Impacto Titânico', element }) }),
  L({ id: 'ult_feixe', name: 'Feixe Supremo', category: 'supremo', ultimate: true, description: 'Feixe que atravessa toda a arena.', build: (id, element) => ultBeam({ id, name: 'Feixe Supremo', element }) }),
  L({ id: 'ult_chuva', name: 'Chuva Celeste', category: 'supremo', ultimate: true, description: 'Projéteis caem do céu ao redor do adversário.', build: (id, element) => ultRain({ id, name: 'Chuva Celeste', element }) }),
].map((e) => [e.id, e]));

export function abilitiesForClass(classId: ClassId, pool: string[]): AbilityLibraryEntry[] {
  void classId;
  return pool.map((id) => ABILITY_LIBRARY[id]).filter(Boolean);
}
