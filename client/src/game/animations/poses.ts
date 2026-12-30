import type { BoneName } from '../characters/skeleton';

/**
 * Sistema de poses semânticas. Cada pose é descrita em termos de corpo (inclinar, girar,
 * braço para frente/lado, flexão do cotovelo, perna, joelho...) e compilada para rotações
 * de ossos. Os pés são mantidos no chão resolvendo a flexão do joelho para uma altura de quadril.
 */
export const POSE_BONES: BoneName[] = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'shoulderL', 'upperArmL', 'forearmL', 'handL',
  'shoulderR', 'upperArmR', 'forearmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
];
export const NB = POSE_BONES.length;
/** layout: [rot x,y,z por osso] + [offset do quadril x,y,z] */
export const POSE_LEN = NB * 3 + 3;
export type Pose = Float32Array;

export interface Arm { fwd?: number; out?: number; twist?: number; bend?: number; wrist?: number; shrug?: number }
export interface Leg { fwd?: number; out?: number; knee?: number; foot?: number; twist?: number }
export interface PoseSpec {
  y?: number; x?: number; z?: number;
  pitch?: number; yaw?: number; roll?: number;
  lean?: number; turn?: number; side?: number;
  head?: { nod?: number; turn?: number; tilt?: number };
  armL?: Arm; armR?: Arm; legL?: Leg; legR?: Leg;
}

const T = 0.42;
const S = 0.41;
/** Calcula a flexão do joelho para o pé tocar o chão com o quadril abaixado em `drop`. */
export function leg(drop: number, fwd: number, out = 0, extra: Partial<Leg> = {}): Leg {
  const target = T + S - Math.max(0, drop);
  const c = (target - T * Math.cos(fwd)) / S;
  const rel = Math.acos(Math.max(-1, Math.min(1, c)));
  // T·cos(fwd) + S·cos(fwd − joelho) = altura alvo; o joelho dobra para trás: joelho = fwd + rel
  return { fwd, out, knee: Math.max(0, fwd + rel), ...extra };
}

const idx = (b: BoneName) => POSE_BONES.indexOf(b) * 3;

export function compile(p: PoseSpec): Pose {
  const o = new Float32Array(POSE_LEN);
  const set = (b: BoneName, x: number, y: number, z: number) => { const i = idx(b); o[i] = x; o[i + 1] = y; o[i + 2] = z; };
  const pitch = p.pitch ?? 0;
  set('hips', pitch, p.yaw ?? 0, p.roll ?? 0);
  const lean = p.lean ?? 0, turn = p.turn ?? 0, side = p.side ?? 0;
  set('spine', lean * 0.45, turn * 0.5, side * 0.5);
  set('chest', lean * 0.55, turn * 0.5, side * 0.5);
  const h = p.head ?? {};
  set('neck', (h.nod ?? 0) * 0.4, (h.turn ?? 0) * 0.4, (h.tilt ?? 0) * 0.4);
  set('head', (h.nod ?? 0) * 0.6, (h.turn ?? 0) * 0.6, (h.tilt ?? 0) * 0.6);
  for (const [s, sign, a] of [['L', 1, p.armL], ['R', -1, p.armR]] as const) {
    const arm = a ?? {};
    set(`shoulder${s}` as BoneName, 0, 0, sign * (arm.shrug ?? 0));
    set(`upperArm${s}` as BoneName, -(arm.fwd ?? 0), sign * (arm.twist ?? 0), sign * (0.08 + (arm.out ?? 0)));
    set(`forearm${s}` as BoneName, -(arm.bend ?? 0), 0, 0);
    set(`hand${s}` as BoneName, arm.wrist ?? 0, 0, 0);
  }
  for (const [s, sign, l] of [['L', 1, p.legL], ['R', -1, p.legR]] as const) {
    const lg = l ?? {};
    const fwd = lg.fwd ?? 0, knee = lg.knee ?? 0;
    set(`thigh${s}` as BoneName, -fwd, sign * (lg.twist ?? 0), sign * (lg.out ?? 0));
    set(`shin${s}` as BoneName, knee, 0, 0);
    // mantém a sola paralela ao chão
    set(`foot${s}` as BoneName, (lg.foot ?? 0) + fwd - knee - pitch, 0, 0);
  }
  const r = NB * 3;
  o[r] = p.x ?? 0; o[r + 1] = p.y ?? 0; o[r + 2] = p.z ?? 0;
  return o;
}

export function lerpPose(a: Pose, b: Pose, t: number, out: Pose): Pose {
  for (let i = 0; i < POSE_LEN; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

export function addPose(a: Pose, b: Pose, w: number, out: Pose): Pose {
  for (let i = 0; i < POSE_LEN; i++) out[i] = a[i] + b[i] * w;
  return out;
}

export const ease = {
  out: (t: number) => 1 - (1 - t) * (1 - t),
  in: (t: number) => t * t,
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  back: (t: number) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
};

// =====================================================================================
// Posturas de base por classe (a guarda de luta)
// =====================================================================================

const D = 0.07;
/** Postura de guarda: a do estilo de luta quando existir, senão a da classe. */
export function stanceFor(cls: string, style?: string): PoseSpec {
  return (style && STANCES[style]) || STANCES[cls] || STANCES.lutador;
}

export const STANCES: Record<string, PoseSpec> = {
  lutador: {
    y: -D, yaw: -0.35, turn: -0.15, lean: 0.08, head: { nod: 0.12, turn: 0.42 },
    armL: { fwd: 1.05, out: 0.12, bend: 1.75, twist: 0.25 }, armR: { fwd: 0.75, out: 0.22, bend: 2.15, twist: 0.2 },
    legL: leg(D, 0.38, 0.06), legR: leg(D, -0.22, 0.1),
  },
  // ---- posturas por estilo de luta (sobrepõem a da classe na guarda/parado)
  /** boxe: guarda alta e fechada, queixo baixo, peso na ponta dos pés */
  boxe: {
    y: -D * 1.1, yaw: -0.42, turn: -0.22, lean: 0.14, head: { nod: 0.24, turn: 0.45 },
    armL: { fwd: 1.25, out: 0.05, bend: 2.05, twist: 0.35 }, armR: { fwd: 1.05, out: 0.12, bend: 2.35, twist: 0.3 },
    legL: leg(D * 1.1, 0.3, 0.08), legR: leg(D * 1.1, -0.26, 0.12),
  },
  /** kickboxing: base mais aberta e de lado, mãos mais baixas, perna da frente leve para chutar */
  chutes: {
    y: -D * 0.8, yaw: -0.6, turn: -0.12, lean: 0.02, head: { nod: 0.1, turn: 0.55 },
    armL: { fwd: 0.95, out: 0.2, bend: 1.6, twist: 0.2 }, armR: { fwd: 0.7, out: 0.28, bend: 1.95, twist: 0.2 },
    legL: leg(D * 0.8, 0.42, 0.04), legR: leg(D * 0.8, -0.3, 0.14),
  },
  /** luta agarrada: base baixa e larga, tronco inclinado, braços abertos para agarrar */
  agarrao: {
    y: -D * 1.7, yaw: -0.25, turn: -0.08, lean: 0.3, head: { nod: 0.05, turn: 0.32 },
    armL: { fwd: 0.95, out: 0.45, bend: 1.05, twist: 0.1 }, armR: { fwd: 0.85, out: 0.5, bend: 1.2, twist: 0.1 },
    legL: leg(D * 1.7, 0.34, 0.16), legR: leg(D * 1.7, -0.3, 0.2),
  },
  espadachim: {
    y: -D, yaw: -0.5, turn: -0.1, lean: 0.06, head: { nod: 0.08, turn: 0.5 },
    armR: { fwd: 0.95, out: -0.15, bend: 0.85, wrist: -0.5 }, armL: { fwd: 0.85, out: -0.45, bend: 1.15 },
    legL: leg(D, 0.32, 0.05), legR: leg(D, -0.25, 0.12),
  },
  mago: {
    y: -0.02, yaw: -0.3, turn: -0.1, head: { nod: 0.05, turn: 0.35 },
    armR: { fwd: 0.6, out: 0.15, bend: 0.9, wrist: -0.6 }, armL: { fwd: 0.9, out: 0.35, bend: 0.7, wrist: 0.3 },
    legL: leg(0.02, 0.18, 0.06), legR: leg(0.02, -0.12, 0.08),
  },
  assassino: {
    y: -0.16, yaw: -0.4, lean: 0.32, head: { nod: -0.2, turn: 0.4 },
    armL: { fwd: 0.95, out: 0.3, bend: 1.5, wrist: 0.6 }, armR: { fwd: 0.55, out: 0.4, bend: 1.3, wrist: 0.6 },
    legL: leg(0.16, 0.55, 0.12), legR: leg(0.16, -0.15, 0.18),
  },
  guardiao: {
    y: -0.09, yaw: -0.3, turn: -0.15, lean: 0.06, head: { nod: 0.1, turn: 0.35 },
    armL: { fwd: 1.15, out: -0.05, bend: 1.55, twist: 0.4 }, armR: { fwd: 0.35, out: 0.35, bend: 1.15, wrist: -0.4 },
    legL: leg(0.09, 0.32, 0.12), legR: leg(0.09, -0.22, 0.16),
  },
  invocador: {
    y: -0.03, yaw: -0.25, head: { nod: 0.05, turn: 0.3 },
    armR: { fwd: 0.85, out: 0.2, bend: 1.2, wrist: -0.3 }, armL: { fwd: 0.65, out: 0.4, bend: 0.6, wrist: 0.4 },
    legL: leg(0.03, 0.2, 0.05), legR: leg(0.03, -0.12, 0.08),
  },
};

const merge = (a: PoseSpec, b: PoseSpec): PoseSpec => ({
  ...a, ...b,
  head: { ...a.head, ...b.head },
  armL: { ...a.armL, ...b.armL }, armR: { ...a.armR, ...b.armR },
  legL: b.legL ?? a.legL, legR: b.legR ?? a.legR,
});

// =====================================================================================
// Clipes de golpes: preparação (wind) → impacto (strike) → recuperação
// =====================================================================================

export interface ClipSpec {
  wind: PoseSpec;
  strike: PoseSpec | PoseSpec[];
  /** pose opcional de finalização antes de voltar à guarda */
  recover?: PoseSpec;
  /** troca de pose de impacto a cada N frames (golpes múltiplos) */
  cycle?: number;
}

const crouchBase = (st: PoseSpec): PoseSpec => merge(st, { y: -0.36, lean: 0.25, legL: leg(0.36, 0.95, 0.15), legR: leg(0.36, 0.55, 0.2) });

/** Clipes dependem da classe (postura) — gerados sob demanda. */
export function clipFor(anim: string, cls: string): ClipSpec {
  const st = STANCES[cls] ?? STANCES.lutador;
  const c = (wind: PoseSpec, strike: PoseSpec | PoseSpec[], recover?: PoseSpec, cycle?: number): ClipSpec => ({
    wind: merge(st, wind),
    strike: Array.isArray(strike) ? strike.map((s) => merge(st, s)) : merge(st, strike),
    recover: recover ? merge(st, recover) : undefined,
    cycle,
  });
  const cr = crouchBase(st);
  const cc = (wind: PoseSpec, strike: PoseSpec): ClipSpec => ({ wind: merge(cr, wind), strike: merge(cr, strike) });
  const air: PoseSpec = { legL: { fwd: 0.9, knee: 1.6 }, legR: { fwd: 0.4, knee: 1.3 } };
  const lunge = (d: number): Partial<PoseSpec> => ({ y: -d, legL: leg(d, 0.75, 0.05), legR: leg(d, -0.45, 0.1) });

  switch (anim) {
    // ---------------- desarmado
    case 'jab': return c({ turn: -0.2, armL: { fwd: 1.1, bend: 1.9 } }, { turn: -0.6, lean: 0.12, armL: { fwd: 1.5, bend: 0.08, out: 0.02, twist: 1.2 } });
    case 'cross': return c({ turn: -0.35 }, { turn: 0.45, lean: 0.15, yaw: 0, armR: { fwd: 1.52, bend: 0.1, out: -0.05, twist: 1.2 }, armL: { fwd: 0.8, bend: 2.0 } });
    case 'hook': return c({ turn: -0.55, armL: { fwd: 1.1, out: 0.7, bend: 1.5 } }, { turn: 0.55, lean: 0.12, armL: { fwd: 1.35, out: 0.15, bend: 1.45, twist: -0.3 } });
    case 'heavyPunch':
    case 'punchProjectile': return c({ turn: -0.9, lean: 0.05, armR: { fwd: 0.25, bend: 2.3 } }, { ...lunge(0.12), turn: 0.6, lean: 0.25, yaw: 0, armR: { fwd: 1.55, bend: 0, twist: 1.3 }, armL: { fwd: 0.6, bend: 2.0, out: 0.3 } });
    case 'kickMid': return c({ lean: -0.1, legR: { fwd: 1.2, knee: 1.9 } }, { lean: -0.25, legR: { fwd: 1.55, knee: 0.15 }, legL: leg(0.05, 0.05) });
    case 'roundhouse': return c({ yaw: -0.6, legR: { fwd: 0.9, out: 0.6, knee: 1.8 } }, { yaw: 0.7, lean: -0.3, side: -0.3, legR: { fwd: 1.35, out: 0.95, knee: 0.2 }, legL: leg(0.05, 0.05) });
    // chute machado (golpe alto de surpresa): perna sobe esticada acima da cabeça e desce sobre o rival
    case 'axeKick': return c({ lean: -0.25, armL: { fwd: 0.5, out: 0.6, bend: 0.8 }, armR: { fwd: 0.3, out: 0.7, bend: 0.9 }, legR: { fwd: 2.35, out: 0.15, knee: 0.15 }, legL: leg(0.08, 0.1) }, { lean: 0.35, y: -0.08, armL: { fwd: 0.9, out: 0.3, bend: 1.2 }, armR: { fwd: 0.4, out: 0.5, bend: 1.0 }, legR: { fwd: 0.75, knee: 0.1 }, legL: leg(0.15, 0.35) });
    case 'crouchJab': return cc({}, { armL: { fwd: 1.45, bend: 0.15, twist: 1.2 }, turn: -0.4 });
    case 'sweep': return cc({ turn: -0.6 }, { y: -0.52, turn: 0.9, lean: 0.4, armL: { fwd: 0.7, out: 0.5, bend: 0.2 }, legR: { fwd: 0.7, out: 1.35, knee: 0.1 } });
    case 'airKnee': return c({ ...air }, { ...air, legR: { fwd: 1.8, knee: 2.2 }, lean: 0.15, armL: { fwd: 1.1, bend: 1.8 } });
    case 'airAxe': return c({ ...air, legR: { fwd: 1.9, knee: 0.3 }, lean: -0.3 }, { ...air, legR: { fwd: 0.3, knee: 0.1 }, lean: 0.4 });
    case 'throw': return c({ armL: { fwd: 1.4, bend: 0.5, out: 0.2 }, armR: { fwd: 1.4, bend: 0.5, out: 0.2 }, lean: 0.3 }, { turn: 1.0, lean: -0.3, armL: { fwd: 2.2, bend: 0.3 }, armR: { fwd: 2.4, bend: 0.3 } });

    // ---------------- espada
    case 'slashH':
    case 'slashWave': return c({ turn: -0.7, armR: { fwd: 1.0, out: 1.2, bend: 0.5, wrist: -0.3 } }, { turn: 0.7, lean: 0.15, ...lunge(0.1), armR: { fwd: 1.35, out: -0.5, bend: 0.15, wrist: 0.3 } });
    case 'slashBack': return c({ turn: 0.5, armR: { fwd: 1.3, out: -0.6, bend: 0.4 } }, { turn: -0.7, armR: { fwd: 1.2, out: 1.1, bend: 0.2, wrist: -0.4 } });
    case 'slashV': return c({ lean: -0.15, armR: { fwd: 2.9, out: 0.1, bend: 0.6 }, armL: { fwd: 2.7, out: -0.3, bend: 0.8 } }, { lean: 0.45, ...lunge(0.16), armR: { fwd: 0.9, out: -0.1, bend: 0.1, wrist: 0.3 }, armL: { fwd: 0.8, out: -0.4, bend: 0.4 } });
    case 'thrust': return c({ turn: -0.6, armR: { fwd: 0.9, bend: 1.6, wrist: -0.4 } }, { turn: -0.4, lean: 0.35, ...lunge(0.22), armR: { fwd: 1.55, bend: 0.02, wrist: -1.5 } });
    case 'crouchSlash': return cc({ armR: { fwd: 0.6, out: 1.0, bend: 0.5 } }, { turn: 0.5, armR: { fwd: 1.2, out: -0.4, bend: 0.1 } });
    case 'lowSweepBlade': return cc({ turn: -0.5, armR: { fwd: 0.5, out: 1.2 } }, { y: -0.48, turn: 0.8, armR: { fwd: 0.5, out: -0.6, bend: 0.1, wrist: 0.4 } });
    case 'airSlash': return c({ ...air, armR: { fwd: 2.3, out: 0.6, bend: 0.4 } }, { ...air, lean: 0.3, armR: { fwd: 1.1, out: -0.4, bend: 0.1 } });
    case 'airSlashDown': return c({ ...air, lean: -0.3, armR: { fwd: 3.0, bend: 0.5 } }, { ...air, lean: 0.6, armR: { fwd: 0.6, bend: 0.1, wrist: 0.5 } });
    case 'risingSlash': return c({ y: -0.25, legL: leg(0.25, 0.7), legR: leg(0.25, 0.1), armR: { fwd: 0.2, out: 0.3, bend: 0.2 } }, { lean: -0.25, armR: { fwd: 3.0, out: 0.1, bend: 0.1 }, legL: { fwd: 0.6, knee: 1.1 }, legR: { fwd: -0.2, knee: 0.3 } });
    case 'dashSlash': return c({ lean: 0.4, armR: { fwd: 1.2, out: 1.0 } }, [{ lean: 0.5, armR: { fwd: 1.4, out: -0.5, bend: 0.1 } }, { lean: 0.5, armR: { fwd: 1.3, out: 1.0, bend: 0.2 } }], undefined, 4);
    case 'teleportSlash': return c({ y: -0.35, lean: 0.5, legL: leg(0.35, 1.0), legR: leg(0.35, 0.4), armR: { fwd: 0.5, out: -0.6, bend: 1.4 } }, { ...lunge(0.2), lean: 0.4, turn: 0.6, armR: { fwd: 1.4, out: 1.0, bend: 0.05, wrist: -0.4 } });
    case 'iaiStance':
    case 'counterStance': return c({ y: -0.2, lean: 0.25, turn: -0.5, armR: { fwd: 0.55, out: -0.7, bend: 1.7, wrist: -0.6 }, armL: { fwd: 0.4, out: -0.4, bend: 1.2 }, legL: leg(0.2, 0.6), legR: leg(0.2, -0.3) }, { y: -0.22, lean: 0.25, turn: -0.5, armR: { fwd: 0.55, out: -0.7, bend: 1.75, wrist: -0.6 }, armL: { fwd: 0.4, out: -0.4, bend: 1.2 }, legL: leg(0.22, 0.6), legR: leg(0.22, -0.3) });
    case 'counterStrike': return c({ turn: -0.8, armR: { fwd: 0.6, out: -0.7, bend: 1.6 } }, { ...lunge(0.2), turn: 0.9, lean: 0.3, armR: { fwd: 1.5, out: 1.1, bend: 0, wrist: -0.3 } });

    // ---------------- cajado / magia
    case 'staffJab': return c({ armR: { fwd: 0.8, bend: 1.4 } }, { lean: 0.2, armR: { fwd: 1.5, bend: 0.1, wrist: -1.4 }, armL: { fwd: 1.2, bend: 0.4 } });
    case 'staffSwing': return c({ turn: -0.7, armR: { fwd: 1.0, out: 1.2, bend: 0.4 } }, { turn: 0.7, armR: { fwd: 1.3, out: -0.5, bend: 0.1 } });
    case 'staffSpin': return c({ armR: { fwd: 2.6, bend: 0.4 } }, { turn: 1.2, lean: 0.2, armR: { fwd: 1.4, out: 0.8, bend: 0.2 } });
    case 'staffBlast':
    case 'castForward':
    case 'spiritPalm':
    case 'spiritBurst': return c({ turn: -0.6, lean: -0.1, armL: { fwd: 0.6, out: -0.2, bend: 1.8 }, armR: { fwd: 0.5, bend: 1.6 } }, { ...lunge(0.1), turn: 0.1, lean: 0.18, armL: { fwd: 1.55, out: 0.1, bend: 0.05, wrist: 0.9 }, armR: { fwd: 1.4, out: -0.15, bend: 0.2, wrist: 0.5 } });
    case 'staffLow':
    case 'lowSweep':
    case 'lowSlash': return cc({}, { turn: 0.4, armR: { fwd: 1.2, out: -0.2, bend: 0.1 } });
    case 'staffSweep':
    case 'spiritSweep':
    case 'slide': return cc({ turn: -0.5 }, { y: -0.55, lean: 0.1, turn: 0.6, legR: { fwd: 0.9, out: 1.2, knee: 0.1 }, armR: { fwd: 0.6, out: 0.8 } });
    case 'airStaff':
    case 'airLantern':
    case 'airDagger': return c({ ...air, armR: { fwd: 2.2, out: 0.5, bend: 0.5 } }, { ...air, lean: 0.3, armR: { fwd: 1.2, out: -0.3, bend: 0.1 } });
    case 'airStaffDown':
    case 'airSpirit':
    case 'airDive':
    case 'airSlam':
    case 'airMace': return c({ ...air, lean: -0.3, armR: { fwd: 3.0, bend: 0.4 }, armL: { fwd: 2.5, bend: 0.5 } }, { ...air, lean: 0.6, armR: { fwd: 0.7, bend: 0.1 }, armL: { fwd: 0.8, bend: 0.2 } });
    case 'castUp':
    case 'summon':
    case 'ultRain': return c({ y: -0.1, lean: 0.2, armR: { fwd: 0.8, bend: 1.2 }, armL: { fwd: 0.6, bend: 1.4 } }, { lean: -0.25, head: { nod: -0.5 }, armR: { fwd: 2.9, out: 0.3, bend: 0.1, wrist: 0.6 }, armL: { fwd: 2.2, out: 0.8, bend: 0.3 } });
    case 'castGround': return c({ armR: { fwd: 2.4, bend: 0.4 } }, { y: -0.3, lean: 0.75, legL: leg(0.3, 0.9), legR: leg(0.3, 0.2), armR: { fwd: 0.6, bend: 0.1, wrist: 1.2 }, armL: { fwd: 0.5, out: 0.6 } });
    case 'beamCast':
    case 'ultBeam': return c({ turn: -0.9, y: -0.1, armL: { fwd: 0.4, out: -0.3, bend: 1.6 }, armR: { fwd: 0.3, bend: 1.8 }, legL: leg(0.1, 0.5, 0.2), legR: leg(0.1, -0.4, 0.25) }, { turn: 0, y: -0.16, lean: 0.1, armL: { fwd: 1.55, out: 0.05, bend: 0.05, wrist: 1.1 }, armR: { fwd: 1.5, out: -0.05, bend: 0.1, wrist: 1.1 }, legL: leg(0.16, 0.6, 0.25), legR: leg(0.16, -0.5, 0.3) });
    case 'burst':
    case 'sealBurst': return c({ y: -0.15, lean: 0.35, armL: { fwd: 1.3, out: -0.6, bend: 1.0 }, armR: { fwd: 1.3, out: -0.6, bend: 1.0 }, legL: leg(0.15, 0.35, 0.2), legR: leg(0.15, -0.2, 0.25) }, { lean: -0.3, head: { nod: -0.3 }, armL: { fwd: 1.1, out: 1.4, bend: 0.1 }, armR: { fwd: 1.1, out: 1.4, bend: 0.1 }, legL: leg(0.05, 0.3, 0.4), legR: leg(0.05, -0.2, 0.4) });
    case 'powerUp':
    case 'ultCharge': return c({ y: -0.12, lean: 0.3, armL: { fwd: 0.4, out: 0.3, bend: 1.8 }, armR: { fwd: 0.4, out: 0.3, bend: 1.8 } }, { y: -0.14, lean: -0.25, head: { nod: -0.35 }, armL: { fwd: 0.15, out: 0.6, bend: 1.2 }, armR: { fwd: 0.15, out: 0.6, bend: 1.2 }, legL: leg(0.14, 0.25, 0.35), legR: leg(0.14, -0.2, 0.35) });

    // ---------------- adagas / assassino
    case 'daggerJab': return c({ armL: { fwd: 1.0, bend: 1.7 } }, { turn: -0.5, lean: 0.35, armL: { fwd: 1.5, bend: 0.1, wrist: -1.2 } });
    case 'daggerCross': return c({ turn: -0.4 }, { turn: 0.6, lean: 0.35, armR: { fwd: 1.45, out: -0.6, bend: 0.2 } });
    case 'daggerSpin': return c({ turn: -0.9 }, { yaw: 1.2, lean: 0.25, armL: { fwd: 1.2, out: 1.2, bend: 0.1 }, armR: { fwd: 1.2, out: 1.2, bend: 0.1 } });
    case 'spinKick': return c({ yaw: -0.8, legR: { fwd: 0.8, out: 0.8, knee: 1.6 } }, { yaw: 1.2, lean: -0.35, side: -0.4, legR: { fwd: 1.2, out: 1.2, knee: 0.1 }, legL: leg(0.04, 0.05) });
    case 'throwKunai': return c({ turn: -0.7, armR: { fwd: 1.6, out: 0.9, bend: 1.4 } }, { turn: 0.5, lean: 0.25, armR: { fwd: 1.4, out: -0.3, bend: 0.05, wrist: 0.8 } });
    case 'teleport':
    case 'teleportStrike': return c({ y: -0.4, lean: 0.6, legL: leg(0.4, 1.1), legR: leg(0.4, 0.4), armL: { fwd: 0.4, bend: 1.4 }, armR: { fwd: 0.3, bend: 1.4 } }, { ...lunge(0.15), lean: 0.45, turn: 0.4, armL: { fwd: 1.3, out: 0.6, bend: 0.1, wrist: -1 }, armR: { fwd: 1.2, out: 0.9, bend: 0.1 } });
    case 'diveKick': return c({ ...air, lean: 0.2 }, { pitch: 0.55, lean: -0.3, legR: { fwd: 0.6, knee: 0 }, legL: { fwd: 1.4, knee: 2.0 }, armL: { fwd: 0.5, out: 0.6, bend: 0.4 }, armR: { fwd: 0.2, out: 0.8, bend: 0.3 } });

    // ---------------- guardião
    case 'shieldBash': return c({ armL: { fwd: 1.0, bend: 1.8 } }, { lean: 0.3, ...lunge(0.12), armL: { fwd: 1.6, bend: 0.5, twist: 0.6 } });
    case 'maceSwing': return c({ turn: -0.8, armR: { fwd: 1.0, out: 1.3, bend: 0.4 } }, { turn: 0.6, lean: 0.2, armR: { fwd: 1.4, out: -0.4, bend: 0.1 } });
    case 'maceOverhead': return c({ lean: -0.2, armR: { fwd: 3.0, bend: 0.6 } }, { lean: 0.5, ...lunge(0.18), armR: { fwd: 0.9, bend: 0.1 } });
    case 'shieldCharge':
    case 'shoulderCharge': return c({ turn: -0.9, lean: 0.25, armL: { fwd: 0.9, bend: 1.8 } }, { turn: -0.7, lean: 0.5, ...lunge(0.18), armL: { fwd: 1.3, out: 0.1, bend: 1.3 }, armR: { fwd: 0.2, out: 0.5, bend: 1.4 } });
    case 'lowShield': return cc({}, { armL: { fwd: 1.3, bend: 0.8 }, lean: 0.4 });
    case 'groundSlam':
    case 'groundPound': return c({ y: -0.05, lean: -0.3, armR: { fwd: 2.9, bend: 0.4 }, armL: { fwd: 2.6, bend: 0.5 } }, { y: -0.45, lean: 0.8, legL: leg(0.45, 1.1, 0.3), legR: leg(0.45, 0.5, 0.35), armR: { fwd: 0.7, bend: 0.1 }, armL: { fwd: 0.6, bend: 0.1 } });

    // ---------------- invocador
    case 'lanternSwing': return c({ turn: -0.6, armR: { fwd: 1.2, out: 1.0, bend: 0.5 } }, { turn: 0.6, armR: { fwd: 1.35, out: -0.4, bend: 0.2 } });
    case 'lanternBack': return c({ turn: 0.4 }, { turn: -0.6, armR: { fwd: 1.2, out: 1.0, bend: 0.2 } });

    // ---------------- investidas / golpes ascendentes
    case 'uppercut': return c({ y: -0.28, lean: 0.35, legL: leg(0.28, 0.75), legR: leg(0.28, 0.1), armR: { fwd: 0.2, bend: 2.0 } }, { lean: -0.25, turn: 0.4, head: { nod: -0.4 }, armR: { fwd: 3.0, bend: 0.15, twist: 1.2 }, armL: { fwd: 0.6, out: 0.4, bend: 1.6 }, legL: { fwd: 0.7, knee: 1.3 }, legR: { fwd: -0.15, knee: 0.4 } });
    case 'dashPunch': return c({ lean: 0.4, armR: { fwd: 0.5, bend: 2.0 } }, [{ lean: 0.5, ...lunge(0.15), armR: { fwd: 1.55, bend: 0.05, twist: 1.2 } }, { lean: 0.5, ...lunge(0.15), armL: { fwd: 1.55, bend: 0.05, twist: 1.2 }, armR: { fwd: 0.8, bend: 2 } }], undefined, 4);

    // ---------------- supremos
    case 'ultRush':
    case 'ultRushBlades': return c({ lean: 0.55, y: -0.15, legL: leg(0.15, 0.9), legR: leg(0.15, -0.6) }, [{ lean: 0.4, ...lunge(0.15), turn: -0.5, armL: { fwd: 1.55, bend: 0.05, twist: 1.2 } }, { lean: 0.4, ...lunge(0.15), turn: 0.5, armR: { fwd: 1.55, bend: 0.05, twist: 1.2 } }], undefined, 5);
    case 'ultSlash': return c({ y: -0.3, lean: 0.4, turn: -0.9, armR: { fwd: 0.5, out: -0.8, bend: 1.7 }, legL: leg(0.3, 0.8), legR: leg(0.3, -0.3) }, { ...lunge(0.25), turn: 1.0, lean: 0.25, armR: { fwd: 1.4, out: 1.4, bend: 0, wrist: -0.3 }, armL: { fwd: 0.4, out: 0.9 } });
    case 'ultSlam': return c({ lean: -0.3, armR: { fwd: 3.0, bend: 0.3 }, armL: { fwd: 2.9, bend: 0.3 }, legL: { fwd: 0.9, knee: 1.5 }, legR: { fwd: 0.6, knee: 1.3 } }, { y: -0.5, lean: 0.85, legL: leg(0.5, 1.15, 0.35), legR: leg(0.5, 0.55, 0.4), armR: { fwd: 0.6, bend: 0.1 }, armL: { fwd: 0.6, bend: 0.1 } });
    default: return c({}, { lean: 0.2, armR: { fwd: 1.4, bend: 0.2 } });
  }
}

// =====================================================================================
// Poses de estado
// =====================================================================================

export function statePose(kind: string, cls: string): PoseSpec {
  const st = STANCES[cls] ?? STANCES.lutador;
  switch (kind) {
    case 'crouch': return crouchBase(st);
    case 'block': return merge(st, { lean: 0.15, head: { nod: 0.3 }, armL: { fwd: 1.35, out: -0.25, bend: 2.1, twist: 0.6 }, armR: { fwd: 1.25, out: -0.15, bend: 2.2, twist: 0.6 } });
    case 'crouchBlock': return merge(crouchBase(st), { lean: 0.45, head: { nod: 0.3 }, armL: { fwd: 1.2, out: -0.25, bend: 2.1 }, armR: { fwd: 1.1, out: -0.2, bend: 2.2 } });
    case 'jumpUp': return merge(st, { lean: 0.1, legL: { fwd: 1.1, knee: 1.9 }, legR: { fwd: 0.6, knee: 1.7 }, armL: { fwd: 1.3, bend: 1.8 }, armR: { fwd: 1.0, bend: 2.0 } });
    case 'jumpDown': return merge(st, { lean: 0.05, legL: { fwd: 0.6, knee: 0.9 }, legR: { fwd: 0.1, knee: 0.6 }, armL: { fwd: 1.0, out: 0.4, bend: 1.4 }, armR: { fwd: 0.7, out: 0.5, bend: 1.5 } });
    case 'hitHigh': return merge(st, { lean: -0.45, head: { nod: -0.7, tilt: 0.3 }, y: -0.04, armL: { fwd: 0.4, out: 0.6, bend: 0.8 }, armR: { fwd: 0.2, out: 0.7, bend: 0.6 }, legL: leg(0.04, 0.2), legR: leg(0.04, -0.3) });
    case 'hitLow': return merge(st, { lean: 0.65, head: { nod: 0.5 }, y: -0.12, armL: { fwd: 0.8, out: 0.2, bend: 1.4 }, armR: { fwd: 0.6, out: 0.3, bend: 1.4 }, legL: leg(0.12, 0.4), legR: leg(0.12, -0.1) });
    case 'stunned': return merge(st, { lean: 0.2, head: { nod: 0.5, tilt: 0.4 }, y: -0.08, armL: { fwd: 0.2, out: 0.2, bend: 0.4 }, armR: { fwd: 0.1, out: 0.25, bend: 0.3 }, legL: leg(0.08, 0.15, 0.12), legR: leg(0.08, -0.1, 0.12) });
    case 'tumble': return { pitch: -0.9, lean: -0.6, head: { nod: -0.6 }, armL: { fwd: 1.8, out: 1.0, bend: 0.4 }, armR: { fwd: 1.6, out: 1.1, bend: 0.5 }, legL: { fwd: 0.9, knee: 1.0 }, legR: { fwd: 0.4, knee: 0.6, out: 0.2 } };
    case 'lying': return { pitch: -1.5, y: -0.8, z: -0.35, head: { nod: 0.15, turn: 0.4 }, armL: { fwd: 0.2, out: 1.1, bend: 0.3 }, armR: { fwd: 0.4, out: 0.9, bend: 0.6 }, legL: { fwd: 0.15, knee: 0.3, out: 0.15 }, legR: { fwd: 0.45, knee: 0.9, out: 0.1 } };
    case 'getupKneel': return merge(st, { y: -0.45, lean: 0.4, legL: leg(0.45, 1.3), legR: { fwd: -0.3, knee: 1.9 }, armR: { fwd: 0.7, bend: 0.3 }, armL: { fwd: 0.9, bend: 1.3 } });
    case 'dodgeSide': return merge(st, { y: -0.18, lean: 0.25, side: 0.45, roll: 0.15, legL: leg(0.18, 0.4, 0.4), legR: leg(0.18, -0.1, 0.35) });
    case 'dodgeBack': return merge(st, { y: -0.12, lean: -0.35, head: { nod: 0.3 }, legL: leg(0.12, 0.5), legR: leg(0.12, -0.5) });
    case 'thrown': return { pitch: -0.4, y: 0.1, lean: -0.5, head: { nod: -0.5 }, armL: { fwd: 1.6, out: 0.8, bend: 0.5 }, armR: { fwd: 1.4, out: 0.9, bend: 0.6 }, legL: { fwd: 0.6, knee: 0.8 }, legR: { fwd: 0.3, knee: 0.5 } };
    case 'walkDepth': return st;
    default: return st;
  }
}

/** Poses de cena: entrada, vitória e derrota. Retorna [início, pico]. */
export function scenePose(key: string, cls: string): [PoseSpec, PoseSpec] {
  const st = STANCES[cls] ?? STANCES.lutador;
  const m = (s: PoseSpec) => merge(st, s);
  const standTall: PoseSpec = { y: 0, yaw: 0, turn: 0, lean: 0, legL: leg(0, 0.1, 0.06), legR: leg(0, -0.08, 0.08) };
  switch (key) {
    case 'introFist': return [m({ ...standTall, armL: { fwd: 1.2, out: -0.5, bend: 1.3 }, armR: { fwd: 1.3, out: -0.45, bend: 1.7 } }), m({ ...standTall, lean: 0.1, head: { nod: 0.2 }, armL: { fwd: 1.25, out: -0.55, bend: 1.3, wrist: 0.3 }, armR: { fwd: 1.35, out: -0.5, bend: 1.8 } })];
    case 'introSword': return [m({ ...standTall, armR: { fwd: 0.2, out: 0.1, bend: 0.1 }, armL: { fwd: 0.4, out: -0.3, bend: 0.8 } }), m({ y: -0.05, turn: -0.4, armR: { fwd: 1.6, out: 0.5, bend: 0.0, wrist: 0.4 }, armL: { fwd: 0.2, out: 0.2 } })];
    case 'introCast': return [m({ ...standTall, armR: { fwd: 0.3, bend: 0.5 }, armL: { fwd: 0.3, out: 0.3 } }), m({ ...standTall, lean: -0.15, head: { nod: -0.3 }, armR: { fwd: 2.8, out: 0.2, bend: 0.1 }, armL: { fwd: 1.2, out: 1.0, bend: 0.2 } })];
    case 'introShadow': return [m({ y: -0.55, lean: 0.7, legL: leg(0.55, 1.2), legR: { fwd: -0.2, knee: 2.0 }, armL: { fwd: 0.6, bend: 0.4 }, armR: { fwd: 0.4, bend: 0.4 } }), m({ y: -0.1, lean: 0.25, head: { nod: 0.2 }, armL: { fwd: 0.9, out: 0.7, bend: 0.3, wrist: 0.8 }, armR: { fwd: 0.7, out: 0.8, bend: 0.3, wrist: 0.8 } })];
    case 'introSlam': return [m({ ...standTall, armL: { fwd: 1.6, bend: 0.8 }, armR: { fwd: 2.6, bend: 0.4 } }), m({ y: -0.3, lean: 0.5, legL: leg(0.3, 0.8, 0.3), legR: leg(0.3, -0.1, 0.35), armL: { fwd: 0.9, bend: 0.8 }, armR: { fwd: 0.6, bend: 0.2 } })];
    case 'introSummon': return [m({ ...standTall, armR: { fwd: 0.5, bend: 1.2 }, armL: { fwd: 0.5, out: 0.4, bend: 1.0 } }), m({ ...standTall, lean: -0.1, armR: { fwd: 1.6, out: 0.6, bend: 0.3 }, armL: { fwd: 1.4, out: 1.0, bend: 0.2, wrist: 0.8 } })];
    case 'introVoid': return [m({ ...standTall, armL: { fwd: 0.2, out: 0.3 }, armR: { fwd: 0.2, out: 0.3 } }), m({ y: 0.15, lean: -0.15, head: { nod: -0.2 }, legL: { fwd: 0.2, knee: 0.5 }, legR: { fwd: -0.1, knee: 0.7 }, armL: { fwd: 0.8, out: 1.3, bend: 0.2 }, armR: { fwd: 0.8, out: 1.3, bend: 0.2 } })];
    case 'victoryFist': return [m(standTall), m({ ...standTall, lean: -0.1, head: { nod: -0.25 }, armR: { fwd: 3.0, out: 0.2, bend: 0.2, twist: 1.0 }, armL: { fwd: 0.4, out: 0.4, bend: 1.6 } })];
    case 'victorySheathe': return [m(standTall), m({ ...standTall, turn: -0.3, head: { nod: 0.25 }, armR: { fwd: 0.6, out: -0.6, bend: 1.4 }, armL: { fwd: 0.4, out: -0.4, bend: 1.2 } })];
    case 'victoryCast': return [m(standTall), m({ ...standTall, lean: -0.2, head: { nod: -0.3 }, armR: { fwd: 2.9, out: 0.1, bend: 0.1 }, armL: { fwd: 0.3, out: 0.8, bend: 0.2 } })];
    case 'victoryBlades': return [m(standTall), m({ ...standTall, head: { nod: 0.15, turn: 0.4 }, armL: { fwd: 1.4, out: -0.6, bend: 1.6 }, armR: { fwd: 1.4, out: -0.6, bend: 1.7 } })];
    case 'victoryShield': return [m(standTall), m({ y: -0.05, lean: -0.05, armL: { fwd: 0.4, out: 0.2, bend: 0.4 }, armR: { fwd: 2.6, out: 0.5, bend: 0.4 } })];
    case 'victoryCheer': return [m({ ...standTall, armL: { fwd: 2.6, out: 0.6 }, armR: { fwd: 2.6, out: 0.6 } }), m({ y: 0.12, lean: -0.15, head: { nod: -0.2 }, armL: { fwd: 2.9, out: 0.4, bend: 0.2 }, armR: { fwd: 2.9, out: 0.4, bend: 0.2 }, legL: { fwd: 0.3, knee: 0.8 }, legR: { fwd: 0.1, knee: 0.9 } })];
    case 'victoryVoid': return [m(standTall), m({ y: 0.25, lean: -0.25, head: { nod: -0.35 }, armL: { fwd: 1.2, out: 1.4, bend: 0.1 }, armR: { fwd: 1.2, out: 1.4, bend: 0.1 }, legL: { fwd: 0.1, knee: 0.4 }, legR: { fwd: -0.1, knee: 0.6 } })];
    case 'defeatKneel': return [m({ y: -0.2, lean: 0.4, head: { nod: 0.6 } }), m({ y: -0.48, lean: 0.55, head: { nod: 0.7 }, legL: leg(0.48, 1.35), legR: { fwd: -0.25, knee: 2.1 }, armR: { fwd: 0.6, bend: 0.2 }, armL: { fwd: 0.3, out: 0.2, bend: 0.4 } })];
    case 'defeatDissolve': return [m({ y: -0.2, lean: 0.4, head: { nod: 0.6 } }), m({ y: -0.52, lean: 0.75, head: { nod: 0.8 }, legL: leg(0.52, 1.4), legR: { fwd: -0.2, knee: 2.2 }, armR: { fwd: 0.5, bend: 0.1 }, armL: { fwd: 0.5, bend: 0.1 } })];
    case 'defeatFall':
    default: return [statePose('tumble', cls), statePose('lying', cls)];
  }
}
