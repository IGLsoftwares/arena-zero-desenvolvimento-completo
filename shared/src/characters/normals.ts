import type { ClassId, Element, HitboxDef, MoveDef } from '../types';

/**
 * Gera os golpes normais (leve x3, pesado, agachados, aéreos e arremesso)
 * a partir da classe e do estilo de luta escolhido.
 */
type Slot = 'L1' | 'L2' | 'L3' | 'H' | 'CL' | 'CH' | 'AL' | 'AH' | 'THROW';

interface BaseNormal {
  slot: Slot; name: string; s: number; a: number; r: number; dmg: number;
  hb: { x: number; y: number; w: number; h: number; d?: number };
  level: MoveDef['level']; hs: number; bs: number; kb: number;
  launch?: number; knockdown?: boolean; hitstop?: number;
  cancel?: MoveDef['cancel']; chainNext?: string; airOnly?: boolean; motion?: MoveDef['motion'];
  type: MoveDef['type'];
}

const BASE: BaseNormal[] = [
  { slot: 'L1', name: 'Golpe Leve', type: 'light', s: 5, a: 3, r: 9, dmg: 38, hb: { x: 0.72, y: 1.36, w: 0.56, h: 0.34 }, level: 'high', hs: 15, bs: 11, kb: 0.035, cancel: ['chain', 'heavy', 'special', 'ultimate'], chainNext: 'L2', motion: [{ frame: 2, vx: 0.03 }] },
  { slot: 'L2', name: 'Golpe Leve II', type: 'light', s: 6, a: 3, r: 11, dmg: 44, hb: { x: 0.8, y: 1.28, w: 0.6, h: 0.38 }, level: 'high', hs: 16, bs: 12, kb: 0.04, cancel: ['chain', 'heavy', 'special', 'ultimate'], chainNext: 'L3', motion: [{ frame: 2, vx: 0.04 }] },
  { slot: 'L3', name: 'Finalizador', type: 'light', s: 9, a: 4, r: 17, dmg: 62, hb: { x: 0.86, y: 1.12, w: 0.72, h: 0.52 }, level: 'mid', hs: 21, bs: 14, kb: 0.1, hitstop: 8, cancel: ['special', 'ultimate'], motion: [{ frame: 3, vx: 0.07 }] },
  { slot: 'H', name: 'Golpe Pesado', type: 'heavy', s: 12, a: 4, r: 19, dmg: 92, hb: { x: 0.96, y: 1.08, w: 0.78, h: 0.58 }, level: 'mid', hs: 22, bs: 15, kb: 0.09, hitstop: 10, cancel: ['special', 'ultimate'], motion: [{ frame: 6, vx: 0.08 }] },
  { slot: 'CL', name: 'Leve Agachado', type: 'light', s: 5, a: 3, r: 9, dmg: 30, hb: { x: 0.72, y: 0.32, w: 0.62, h: 0.36 }, level: 'low', hs: 14, bs: 10, kb: 0.03, cancel: ['heavy', 'special', 'ultimate'] },
  { slot: 'CH', name: 'Rasteira', type: 'heavy', s: 10, a: 4, r: 21, dmg: 70, hb: { x: 0.98, y: 0.24, w: 0.92, h: 0.32 }, level: 'low', hs: 0, bs: 14, kb: 0.05, launch: 0.09, knockdown: true, hitstop: 9, cancel: ['special'] },
  { slot: 'AL', name: 'Aéreo Leve', type: 'light', s: 5, a: 6, r: 8, dmg: 42, hb: { x: 0.6, y: 0.78, w: 0.56, h: 0.52 }, level: 'overhead', hs: 15, bs: 10, kb: 0.03, airOnly: true, cancel: ['heavy'] },
  { slot: 'AH', name: 'Aéreo Pesado', type: 'heavy', s: 8, a: 6, r: 12, dmg: 72, hb: { x: 0.66, y: 0.56, w: 0.72, h: 0.62 }, level: 'overhead', hs: 19, bs: 13, kb: 0.06, hitstop: 9, airOnly: true, cancel: ['special'] },
  { slot: 'THROW', name: 'Arremesso', type: 'throw', s: 5, a: 2, r: 24, dmg: 115, hb: { x: 0.55, y: 1.0, w: 0.62, h: 0.8, d: 0.62 }, level: 'unblockable', hs: 0, bs: 0, kb: 0.12, knockdown: true },
];

interface ClassTemplate {
  reach: number; dmg: number; speed: number; element: Element;
  anims: Record<Slot, string>;
  names?: Partial<Record<Slot, string>>;
}

const TEMPLATES: Record<ClassId, ClassTemplate> = {
  lutador: {
    reach: 1, dmg: 1, speed: 0, element: 'none',
    anims: { L1: 'jab', L2: 'cross', L3: 'hook', H: 'roundhouse', CL: 'crouchJab', CH: 'sweep', AL: 'airKnee', AH: 'airAxe', THROW: 'throw' },
    names: { L1: 'Soco Fraco', L2: 'Soco Médio', L3: 'Soco Forte', H: 'Chute Forte', CL: 'Soco Baixo', CH: 'Rasteira', AL: 'Joelhada Aérea', AH: 'Machado Aéreo' },
  },
  espadachim: {
    reach: 1.35, dmg: 1.06, speed: 1, element: 'none',
    anims: { L1: 'slashH', L2: 'slashBack', L3: 'slashV', H: 'thrust', CL: 'crouchSlash', CH: 'lowSweepBlade', AL: 'airSlash', AH: 'airSlashDown', THROW: 'throw' },
    names: { L1: 'Corte Horizontal', L2: 'Corte Reverso', L3: 'Corte Vertical', H: 'Estocada', AH: 'Corte Descendente' },
  },
  mago: {
    reach: 1.18, dmg: 0.95, speed: 0, element: 'arcane',
    anims: { L1: 'staffJab', L2: 'staffSwing', L3: 'staffSpin', H: 'staffBlast', CL: 'staffLow', CH: 'staffSweep', AL: 'airStaff', AH: 'airStaffDown', THROW: 'throw' },
    names: { L1: 'Toque de Cajado', L2: 'Giro de Cajado', L3: 'Espiral', H: 'Descarga Arcana' },
  },
  assassino: {
    reach: 0.95, dmg: 0.86, speed: -1, element: 'none',
    anims: { L1: 'daggerJab', L2: 'daggerCross', L3: 'daggerSpin', H: 'spinKick', CL: 'lowSlash', CH: 'slide', AL: 'airDagger', AH: 'airDive', THROW: 'throw' },
    names: { L1: 'Estocada Rápida', L2: 'Corte Cruzado', L3: 'Rodopio', H: 'Chute Giratório', CH: 'Deslize' },
  },
  guardiao: {
    reach: 1.12, dmg: 1.08, speed: 2, element: 'earth',
    anims: { L1: 'shieldBash', L2: 'maceSwing', L3: 'maceOverhead', H: 'shieldCharge', CL: 'lowShield', CH: 'groundSlam', AL: 'airMace', AH: 'airSlam', THROW: 'throw' },
    names: { L1: 'Golpe de Escudo', L2: 'Maçada', L3: 'Maça Alta', H: 'Avanço do Escudo', CH: 'Impacto no Solo' },
  },
  invocador: {
    reach: 1.22, dmg: 0.98, speed: 1, element: 'spirit',
    anims: { L1: 'lanternSwing', L2: 'lanternBack', L3: 'spiritPalm', H: 'spiritBurst', CL: 'lowSweep', CH: 'spiritSweep', AL: 'airLantern', AH: 'airSpirit', THROW: 'throw' },
    names: { L1: 'Lanterna', L2: 'Lanterna Reversa', L3: 'Palma Espiritual', H: 'Mão Espiritual' },
  },
};

interface StyleMod { names?: Partial<Record<Slot, string>>; reach?: number; dmg?: number; speed?: number; twoHits?: boolean; armorHeavy?: boolean; armorL3?: boolean; throwDmg?: number; heavyRune?: boolean; heavyBlast?: boolean; airDmg?: number; anims?: Partial<Record<Slot, string>> }

const STYLE_MODS: Record<string, StyleMod> = {
  boxe: { speed: -1, dmg: 0.95, anims: { H: 'heavyPunch' }, names: { H: 'Direto Explosivo' } },
  chutes: { reach: 1.18, dmg: 1.08, speed: 1, anims: { L3: 'kickMid', H: 'roundhouse' }, names: { L3: 'Chute Médio' } },
  agarrao: { dmg: 1.04, speed: 1, armorHeavy: true, throwDmg: 165 },
  iaido: {},
  montante: { reach: 1.22, dmg: 1.16, speed: 2 },
  duplo: { twoHits: true, speed: -1 },
  astral: {},
  elemental: { heavyBlast: true },
  runico: { heavyRune: true },
  laminas: {},
  sombras: { reach: 1.2, speed: 1 },
  acrobata: { airDmg: 1.25 },
  bastiao: { armorHeavy: true, dmg: 0.95 },
  martelo: { dmg: 1.14, speed: 1, armorHeavy: true },
  muralha: { dmg: 0.92, armorHeavy: true, armorL3: true },
  espiritos: {},
  lanterna: { dmg: 1.04 },
  pacto: { dmg: 1.14, speed: 1 },
};

export function buildNormals(classId: ClassId, style: string, element: Element, prefix: string): MoveDef[] {
  const t = TEMPLATES[classId];
  const m = STYLE_MODS[style] ?? {};
  const reach = t.reach * (m.reach ?? 1);
  const dmgMul = t.dmg * (m.dmg ?? 1);
  const speed = t.speed + (m.speed ?? 0);
  const el: Element = t.element === 'none' ? 'none' : element;

  const normals = BASE.map((b) => {
    const isAir = b.slot === 'AL' || b.slot === 'AH';
    const isThrow = b.slot === 'THROW';
    const s = isThrow ? b.s : Math.max(3, b.s + speed);
    let dmg = Math.round(b.dmg * dmgMul * (isAir ? (m.airDmg ?? 1) : 1));
    if (isThrow) dmg = m.throwDmg ?? b.dmg;
    const hbX = b.hb.x * (isThrow ? 1 : reach);
    const hbW = b.hb.w * (isThrow ? 1 : (0.6 + 0.4 * reach));
    const hitboxes: HitboxDef[] = [];
    const d = b.hb.d ?? 0.6;
    if (m.twoHits && !isThrow && (b.type === 'light' || b.slot === 'H')) {
      const half = Math.max(1, Math.floor(b.a / 2));
      hitboxes.push({ x: hbX, y: b.hb.y, w: hbW, h: b.hb.h, d, start: s + 1, end: s + half, group: 0 });
      hitboxes.push({ x: hbX * 1.05, y: b.hb.y, w: hbW, h: b.hb.h, d, start: s + half + 2, end: s + b.a + 2, group: 1 });
      dmg = Math.round(dmg * 0.6);
    } else {
      hitboxes.push({ x: hbX, y: b.hb.y, w: hbW, h: b.hb.h, d, start: s + 1, end: s + b.a, group: 0 });
    }
    if (m.heavyBlast && b.slot === 'H') {
      hitboxes.push({ x: hbX + 0.5, y: b.hb.y, w: 0.9, h: 0.9, d: 0.9, start: s + 3, end: s + b.a + 2, group: 1 });
      dmg = Math.round(dmg * 0.7);
    }
    const anim = (m.anims?.[b.slot]) ?? t.anims[b.slot];
    const move: MoveDef = {
      id: `${prefix}_${b.slot}`,
      name: m.names?.[b.slot] ?? t.names?.[b.slot] ?? b.name,
      type: b.type,
      slot: b.slot,
      startup: s,
      active: b.a + (m.twoHits && hitboxes.length > 1 ? 2 : 0),
      recovery: b.r + (speed > 1 ? 1 : 0),
      damage: dmg,
      hitstun: b.hs,
      blockstun: b.bs,
      hitstop: b.hitstop ?? (b.type === 'heavy' ? 9 : 6),
      knockback: b.kb,
      launch: b.launch,
      knockdown: b.knockdown,
      level: b.level,
      hitboxes,
      cancel: b.cancel,
      chainNext: b.chainNext ? `${prefix}_${b.chainNext}` : undefined,
      motion: b.motion,
      airOnly: b.airOnly,
      landingLag: isAir ? 4 : undefined,
      element: el,
      anim,
      sfx: b.type === 'heavy' ? 'swingHeavy' : 'swingLight',
      interruptible: true,
      chargeable: b.slot === 'H' ? true : undefined,
      energyGain: b.type === 'heavy' ? 7 : 4,
    };
    if ((m.armorHeavy && b.slot === 'H') || (m.armorL3 && b.slot === 'L3')) {
      move.armor = [2, s + b.a];
      move.recovery += 3;
    }
    if (m.heavyRune && b.slot === 'H') {
      move.projectile = {
        frame: s + 1, behavior: 'linear', speed: 0.2, life: 22, w: 0.5, h: 0.5, d: 0.6, ox: 0.9, oy: 1.15,
        damage: 40, hitstun: 18, blockstun: 12, knockback: 0.07, chip: 4, vfx: 'rune', scale: 0.7,
      };
      move.damage = Math.round(move.damage * 0.75);
    }
    return move;
  });
  return [...normals, ...commandMoves(classId, element, prefix, reach, dmgMul, speed, normals)];
}

const EXTRA_ANIMS: Record<ClassId, { FL: [string, string]; BH: [string, string]; FH: [string, string] }> = {
  lutador: { FL: ['kickMid', 'Chute Fraco'], BH: ['uppercut', 'Chute Lançador'], FH: ['axeKick', 'Chute Machado'] },
  espadachim: { FL: ['slashBack', 'Corte Rápido'], BH: ['risingSlash', 'Corte Lançador'], FH: ['slashV', 'Corte Surpresa'] },
  mago: { FL: ['staffJab', 'Estocada de Cajado'], BH: ['staffSpin', 'Espiral Ascendente'], FH: ['axeKick', 'Martelo Arcano'] },
  assassino: { FL: ['kickMid', 'Chute Veloz'], BH: ['risingSlash', 'Lâmina Ascendente'], FH: ['axeKick', 'Calcanhar Sombrio'] },
  guardiao: { FL: ['shieldBash', 'Empurrão de Escudo'], BH: ['uppercut', 'Escudo Ascendente'], FH: ['maceOverhead', 'Martelada Surpresa'] },
  invocador: { FL: ['lanternBack', 'Lanterna Baixa'], BH: ['staffSpin', 'Chama Ascendente'], FH: ['axeKick', 'Selo Descendente'] },
};

/** Golpes de comando e mecânicas universais (iguais para todos, ajustados pela classe). */
function commandMoves(classId: ClassId, element: Element, prefix: string, reach: number, dmgMul: number, speed: number, normals: MoveDef[]): MoveDef[] {
  const ex = EXTRA_ANIMS[classId];
  const el: Element = element;
  const base = { element: el, interruptible: true, hitstop: 8 } as const;
  const H = normals.find((n) => n.slot === 'H')!;
  const hb = (x: number, y: number, w: number, h: number, start: number, end: number, d = 0.62) => [{ x: x * reach, y, w: w * (0.6 + 0.4 * reach), h, d, start, end }];
  const s = (v: number) => Math.max(3, v + speed);
  return [
    { ...base, id: `${prefix}_FL`, name: ex.FL[1], type: 'light', slot: 'FL', startup: s(6), active: 3, recovery: 12, damage: Math.round(42 * dmgMul),
      hitstun: 16, blockstun: 11, knockback: 0.05, level: 'mid', hitboxes: hb(0.95, 0.95, 0.7, 0.5, s(6) + 1, s(6) + 3), cancel: ['heavy', 'special', 'ultimate'],
      motion: [{ frame: 2, vx: 0.05 }], anim: ex.FL[0], energyGain: 4 },
    { ...base, id: `${prefix}_BH`, name: ex.BH[1], type: 'heavy', slot: 'BH', startup: s(9), active: 5, recovery: 21, damage: Math.round(66 * dmgMul),
      hitstun: 0, blockstun: 13, knockback: 0.02, launch: 0.235, level: 'mid', juggle: 0, hitstop: 10,
      hitboxes: hb(0.62, 1.35, 0.75, 1.1, s(9) + 1, s(9) + 5), cancel: ['jump', 'special', 'ultimate'], anim: ex.BH[0], energyGain: 6 },
    { ...base, id: `${prefix}_FH`, name: ex.FH[1], type: 'heavy', slot: 'FH', startup: s(20), active: 4, recovery: 16, damage: Math.round(78 * dmgMul),
      hitstun: 22, blockstun: 12, knockback: 0.07, level: 'overhead', hitstop: 10,
      hitboxes: hb(0.82, 1.05, 0.75, 1.0, s(20) + 1, s(20) + 4), cancel: ['special', 'ultimate'], motion: [{ frame: 4, vx: 0.06, vy: 0.08 }], landingLag: 4, anim: ex.FH[0], energyGain: 6 },
    { ...H, id: `${prefix}_CHG`, name: 'Golpe Carregado', slot: 'CHG', chargeable: undefined, damage: Math.round(H.damage * 1.55), hitstun: 30, blockstun: 20,
      knockback: 0.2, knockdown: true, launch: 0.12, hitstop: 15, guardDamage: 3.2, recovery: H.recovery + 4, energyGain: 10,
      hitboxes: H.hitboxes.map((h) => ({ ...h, w: h.w * 1.25, h: h.h * 1.15 })) },
    { ...base, id: `${prefix}_AT`, name: 'Agarrão Aéreo', type: 'throw', slot: 'AT', startup: 3, active: 3, recovery: 18, damage: 100,
      hitstun: 0, blockstun: 0, knockback: 0.12, knockdown: true, level: 'unblockable', airOnly: true, throwRange: 1.25,
      hitboxes: [{ x: 0.55, y: 0.9, w: 0.7, h: 1.0, d: 0.7, start: 4, end: 6 }], anim: 'throw' },
    { ...base, id: `${prefix}_GC`, name: 'Contra de Guarda', type: 'special', slot: 'GC', startup: 4, active: 4, recovery: 20, damage: 25,
      hitstun: 18, blockstun: 10, knockback: 0.26, level: 'mid', invuln: [1, 12], interruptible: false, energyCost: 25, hitstop: 9,
      hitboxes: [{ x: 0.55, y: 1.0, w: 1.5, h: 1.7, d: 1.3, start: 5, end: 8 }], anim: 'burst', vfx: 'guardCancel' },
    { ...base, id: `${prefix}_AWK`, name: 'Despertar', type: 'special', slot: 'AWK', startup: 24, active: 1, recovery: 10, damage: 0,
      hitstun: 0, blockstun: 0, knockback: 0, level: 'mid', invuln: [1, 34], interruptible: false, energyCost: 50,
      hitboxes: [], buff: { frame: 24, kind: 'power', duration: 540, amount: 1.2 }, anim: 'powerUp', vfx: 'awaken' },
  ];
}
