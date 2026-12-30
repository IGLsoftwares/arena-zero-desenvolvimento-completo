import type { FighterDef, FighterState, MoveDef, SimState } from '@arena-zero/shared';
import type { Expression } from '../characters/face';
import { POSE_BONES, POSE_LEN, clipFor, compile, ease, lerpPose, scenePose, statePose, stanceFor, type Pose } from './poses';

interface CompiledClip { wind: Pose; strikes: Pose[]; recover: Pose | null; cycle: number }

const clipCache = new Map<string, CompiledClip>();
const poseCache = new Map<string, Pose>();

function cachedClip(anim: string, cls: string): CompiledClip {
  const k = `${anim}|${cls}`;
  let c = clipCache.get(k);
  if (!c) {
    const spec = clipFor(anim, cls);
    c = {
      wind: compile(spec.wind),
      strikes: (Array.isArray(spec.strike) ? spec.strike : [spec.strike]).map(compile),
      recover: spec.recover ? compile(spec.recover) : null,
      cycle: spec.cycle ?? 0,
    };
    clipCache.set(k, c);
  }
  return c;
}

function cachedState(kind: string, cls: string): Pose {
  const k = `s|${kind}|${cls}`;
  let p = poseCache.get(k);
  if (!p) { p = compile(statePose(kind, cls)); poseCache.set(k, p); }
  return p;
}

function cachedScene(key: string, cls: string): [Pose, Pose] {
  const k1 = `a|${key}|${cls}`;
  const k2 = `b|${key}|${cls}`;
  if (!poseCache.has(k1)) {
    const [a, b] = scenePose(key, cls);
    poseCache.set(k1, compile(a));
    poseCache.set(k2, compile(b));
  }
  return [poseCache.get(k1)!, poseCache.get(k2)!];
}

const bi = (b: string) => POSE_BONES.indexOf(b as (typeof POSE_BONES)[number]) * 3;
const I = {
  hips: bi('hips'), spine: bi('spine'), chest: bi('chest'), head: bi('head'), neck: bi('neck'),
  thighL: bi('thighL'), shinL: bi('shinL'), footL: bi('footL'), thighR: bi('thighR'), shinR: bi('shinR'), footR: bi('footR'),
  upperArmL: bi('upperArmL'), upperArmR: bi('upperArmR'), forearmL: bi('forearmL'), forearmR: bi('forearmR'),
  root: POSE_BONES.length * 3,
};

export interface SceneInfo { intro: string; victory: string; defeat: string }

/**
 * Converte o estado da simulação (estado, golpe, frame) em pose a cada frame de renderização.
 * As fases do golpe (preparação/ativo/recuperação) vêm diretamente do frame data,
 * então a animação nunca fica dessincronizada da lógica de combate.
 */
export class Animator {
  readonly out: Pose = new Float32Array(POSE_LEN);
  private target: Pose = new Float32Array(POSE_LEN);
  private from: Pose = new Float32Array(POSE_LEN);
  private blend = 1;
  private blendRate = 10;
  private key = '';
  private walkPhase = 0;
  private stance: Pose;
  expression: Expression = 'neutral';
  /** intensidade de brilho de armas/aura (0..1) */
  glow = 0;
  /** nome do osso que lidera o golpe atual (para rastros) */
  trailBone: 'handR' | 'handL' | 'footR' | 'footL' | 'weapon' | null = null;

  constructor(readonly cls: string, readonly scene: SceneInfo, readonly armed: boolean, style?: string) {
    this.stance = compile(stanceFor(cls, style));
    this.out.set(this.stance);
  }

  private setKey(k: string, rate: number): void {
    if (k === this.key) return;
    this.key = k;
    this.from.set(this.out);
    this.blend = 0;
    this.blendRate = rate;
  }

  private moveTarget(f: FighterState, m: MoveDef, s: SimState): void {
    const clip = cachedClip(m.anim, this.cls);
    const S = m.startup;
    const A = m.active;
    const R = Math.max(1, m.recovery);
    let fr = f.moveFrame;
    const cin = s.cinematic && s.cinematic.owner === f.idx ? s.cinematic : null;
    if (m.type === 'ultimate' && s.superFreeze > 0 && s.superOwner === f.idx) {
      const charge = cachedClip('ultCharge', this.cls);
      const t = Math.min(1, (f.stateFrame % 60) / 18);
      lerpPose(charge.wind, charge.strikes[0], ease.out(t), this.target);
      this.target[I.chest] += Math.sin(s.frame * 1.7) * 0.02;
      this.glow = 1;
      return;
    }
    if (cin) {
      const c = m.cinematic!;
      const local = cin.frame - 22;
      const idx = local < 0 ? 0 : Math.floor(local / c.interval);
      const sub = local < 0 ? 0 : (local % c.interval) / c.interval;
      const strike = clip.strikes[idx % clip.strikes.length];
      const alt = clip.strikes[(idx + 1) % clip.strikes.length];
      if (local < 0) lerpPose(clip.wind, strike, ease.out(Math.max(0, (cin.frame) / 22)), this.target);
      else lerpPose(strike, alt, ease.inOut(sub), this.target);
      if (idx >= c.hits) {
        const fin = clipFor('heavyPunch', this.cls);
        void fin;
        lerpPose(this.target, clip.strikes[0], 0.6, this.target);
        this.target[I.spine] += 0.15;
      }
      this.glow = 1;
      return;
    }
    this.glow = m.type === 'ultimate' ? 1 : m.type === 'special' ? 0.6 : 0;
    const strikes = clip.strikes;
    if (fr <= S) {
      lerpPose(this.stance, clip.wind, ease.out(fr / S), this.target);
    } else if (fr <= S + A) {
      const into = fr - S;
      let k = 0;
      if (clip.cycle > 0 && strikes.length > 1) k = Math.floor(into / clip.cycle) % strikes.length;
      const prev = k === 0 ? clip.wind : strikes[(k - 1 + strikes.length) % strikes.length];
      const t = clip.cycle > 0 ? Math.min(1, (into % clip.cycle) / 2) : Math.min(1, into / 2);
      lerpPose(prev, strikes[k], ease.out(t), this.target);
    } else {
      fr = Math.min(fr, S + A + R);
      const t = (fr - S - A) / R;
      const last = strikes[strikes.length - 1];
      const back = clip.recover ?? this.stance;
      lerpPose(last, back, ease.inOut(Math.min(1, t * 1.15)), this.target);
    }
    // rastro: quem lidera o golpe
    const a = m.anim;
    this.trailBone = this.armed && !/kick|Knee|Axe|sweep|roundhouse|dive|slide/i.test(a) ? 'weapon'
      : /kick|Knee|Axe|sweep|roundhouse|dive|slide|spinKick/i.test(a) ? 'footR'
        : /jab|hook|crouchJab|daggerJab/i.test(a) ? 'handL' : 'handR';
  }

  update(f: FighterState, s: SimState, def: FighterDef, dt: number, time: number): Pose {
    const cls = this.cls;
    const st = f.state;
    this.glow = Math.max(0, this.glow - dt * 2);
    this.trailBone = null;
    let expr: Expression = 'neutral';
    const m = f.moveId ? def.moves[f.moveId] : null;

    if ((st === 'attack' || st === 'special' || st === 'ultimate') && m) {
      this.setKey(`m:${m.id}:${s.frame - f.moveFrame}`, 22);
      this.moveTarget(f, m, s);
      expr = 'fierce';
    } else if (st === 'throw' && m) {
      this.setKey(`throw:${s.frame - f.moveFrame}`, 18);
      const clip = cachedClip('throw', cls);
      if (f.moveHit) lerpPose(clip.wind, clip.strikes[0], ease.inOut(Math.min(1, s.fighters[1 - f.idx].stateFrame / 32)), this.target);
      else if (f.moveFrame <= m.startup + m.active) lerpPose(this.stance, clip.wind, ease.out(Math.min(1, f.moveFrame / Math.max(1, m.startup))), this.target);
      else lerpPose(clip.strikes[0], this.stance, ease.inOut(Math.min(1, (f.moveFrame - m.startup - m.active) / Math.max(1, m.recovery))), this.target);
      expr = 'fierce';
    } else {
      switch (st) {
        case 'intro': {
          this.setKey('intro', 6);
          if (s.round === 1) {
            const [a, b] = cachedScene(this.scene.intro, cls);
            const pf = s.phaseFrame;
            if (pf < 45) lerpPose(a, a, 0, this.target);
            else if (pf < 110) lerpPose(a, b, ease.inOut((pf - 45) / 30 > 1 ? 1 : (pf - 45) / 30), this.target);
            else lerpPose(b, this.stance, ease.inOut(Math.min(1, (pf - 110) / 40)), this.target);
            this.glow = pf > 50 && pf < 120 ? 0.8 : 0;
          } else this.target.set(this.stance);
          break;
        }
        case 'walk':
        case 'run': {
          this.setKey(st, 10);
          this.locomotion(f, def, dt, st === 'run');
          break;
        }
        case 'crouch': this.setKey('crouch', 14); this.target.set(cachedState('crouch', cls)); break;
        case 'block': this.setKey(f.crouching ? 'cblock' : 'block', 20); this.target.set(cachedState(f.crouching ? 'crouchBlock' : 'block', cls)); if (f.stun > 0) this.target[I.spine] -= 0.08; break;
        case 'jump': {
          if (f.grounded) { this.setKey('prejump', 25); lerpPose(this.stance, cachedState('crouch', cls), 0.5, this.target); break; }
          this.setKey(f.vy > 0 ? 'jumpUp' : 'jumpDown', 8);
          this.target.set(cachedState(f.vy > 0 ? 'jumpUp' : 'jumpDown', cls));
          break;
        }
        case 'dodge': {
          this.setKey(`dodge${f.dodgeDir}`, 20);
          if (f.dodgeDir === 0) this.target.set(cachedState('dodgeBack', cls));
          else {
            this.target.set(cachedState('dodgeSide', cls));
            // inclina para o lado da esquiva (eixo de profundidade convertido para o espaço do modelo)
            const sideSign = f.dodgeDir * (f.facing > 0 ? 1 : -1);
            this.target[I.spine + 2] *= sideSign; this.target[I.chest + 2] *= sideSign; this.target[I.hips + 2] *= sideSign;
          }
          break;
        }
        case 'hitstun': {
          this.setKey(`hit:${s.frame - f.stateFrame}`, 30);
          const k = Math.max(0, Math.min(1, 1 - (f.stateFrame - 2) / 16));
          lerpPose(this.stance, cachedState(f.crouching ? 'hitLow' : 'hitHigh', cls), ease.out(k), this.target);
          expr = 'hurt';
          break;
        }
        case 'stunned': {
          this.setKey('stunned', 8);
          this.target.set(cachedState('stunned', cls));
          const sw = Math.sin(time * 3.2);
          this.target[I.spine + 2] += sw * 0.12; this.target[I.head + 2] += sw * 0.2; this.target[I.root] += sw * 0.02;
          expr = 'hurt';
          break;
        }
        case 'knockback': {
          this.setKey('knockback', 12);
          lerpPose(cachedState('tumble', cls), cachedState('lying', cls), Math.min(1, f.stateFrame / 45) * (f.vy < 0 ? 0.6 : 0.2), this.target);
          this.target[I.root + 1] = Math.max(this.target[I.root + 1], -0.25);
          expr = f.ko ? 'ko' : 'hurt';
          break;
        }
        case 'knockdown': {
          this.setKey('down', 10);
          this.target.set(cachedState('lying', cls));
          expr = f.ko ? 'ko' : 'hurt';
          break;
        }
        case 'getup': {
          this.setKey('getup', 12);
          const t = Math.min(1, f.stateFrame / 22);
          if (t < 0.5) lerpPose(cachedState('lying', cls), cachedState('getupKneel', cls), ease.inOut(t * 2), this.target);
          else lerpPose(cachedState('getupKneel', cls), this.stance, ease.inOut((t - 0.5) * 2), this.target);
          break;
        }
        case 'thrown': {
          this.setKey('thrown', 14);
          this.target.set(cachedState('thrown', cls));
          if (s.cinematic && s.cinematic.target === f.idx) {
            const jit = Math.sin(s.cinematic.frame * 1.9) * 0.15;
            this.target[I.spine] += jit; this.target[I.head] += jit * 1.5;
          }
          expr = 'hurt';
          break;
        }
        case 'victory': {
          this.setKey('victory', 5);
          const [a, b] = cachedScene(this.scene.victory, cls);
          lerpPose(a, b, ease.back(Math.min(1, f.stateFrame / 36)), this.target);
          this.target[I.chest] += Math.sin(time * 2) * 0.015;
          if (this.scene.victory === 'victoryCheer') this.target[I.root + 1] += Math.abs(Math.sin(time * 6)) * 0.06;
          expr = 'happy';
          this.glow = 0.6;
          break;
        }
        case 'defeat': {
          this.setKey('defeat', 5);
          const [a, b] = cachedScene(this.scene.defeat, cls);
          lerpPose(a, b, ease.inOut(Math.min(1, f.stateFrame / 50)), this.target);
          expr = 'ko';
          break;
        }
        default: {
          this.setKey('idle', 9);
          this.target.set(this.stance);
          const br = Math.sin(time * 2.2 + f.idx);
          this.target[I.chest] += br * 0.018;
          this.target[I.root + 1] += br * 0.006;
          this.target[I.upperArmL] -= br * 0.02;
          this.target[I.upperArmR] -= br * 0.02;
          if (f.landLag > 0) { this.target[I.root + 1] -= 0.08; this.target[I.shinL] += 0.2; this.target[I.shinR] += 0.2; this.target[I.thighL] -= 0.1; this.target[I.thighR] -= 0.1; }
        }
      }
    }
    if (f.counterHitFlash > 0) expr = 'hurt';
    this.expression = expr;
    this.blend = Math.min(1, this.blend + dt * this.blendRate);
    lerpPose(this.from, this.target, ease.out(this.blend), this.out);
    return this.out;
  }

  /** Ciclo de caminhada/corrida procedural (frente, trás e profundidade). */
  private locomotion(f: FighterState, def: FighterDef, dt: number, run: boolean): void {
    const fwdSpeed = f.vx * f.facing;
    const depth = Math.abs(f.vz) > Math.abs(f.vx) * 1.1;
    const speed = Math.hypot(f.vx, f.vz) * 60;
    const dir = fwdSpeed < -0.001 ? -1 : 1;
    this.walkPhase += dt * (run ? 13 : 8.5) * Math.max(0.6, speed / (def.stats.walk * 60)) * (depth ? 1 : dir);
    const ph = this.walkPhase;
    const t = this.target;
    t.set(this.stance);
    if (run) {
      t[I.spine] += 0.25; t[I.chest] += 0.15;
      const a = 0.85;
      t[I.thighL] += -Math.sin(ph) * a; t[I.thighR] += Math.sin(ph) * a;
      t[I.shinL] += Math.max(0, Math.cos(ph)) * 1.3 + 0.2; t[I.shinR] += Math.max(0, -Math.cos(ph)) * 1.3 + 0.2;
      t[I.footL] += -Math.max(0, Math.cos(ph)) * 0.6; t[I.footR] += -Math.max(0, -Math.cos(ph)) * 0.6;
      t[I.upperArmL] += Math.sin(ph) * 0.6; t[I.upperArmR] += -Math.sin(ph) * 0.6;
      t[I.root + 1] += Math.abs(Math.sin(ph)) * 0.05 - 0.04;
    } else if (depth) {
      const a = 0.22;
      t[I.thighL + 2] += Math.max(0, Math.sin(ph)) * a; t[I.thighR + 2] -= Math.max(0, -Math.sin(ph)) * a;
      t[I.shinL] += Math.max(0, Math.sin(ph)) * 0.35; t[I.shinR] += Math.max(0, -Math.sin(ph)) * 0.35;
      t[I.root + 1] += Math.abs(Math.sin(ph)) * 0.015;
    } else {
      const a = 0.42;
      t[I.thighL] += -Math.sin(ph) * a; t[I.thighR] += Math.sin(ph) * a;
      t[I.shinL] += Math.max(0, Math.cos(ph)) * 0.55; t[I.shinR] += Math.max(0, -Math.cos(ph)) * 0.55;
      t[I.footL] += Math.sin(ph) * 0.2; t[I.footR] += -Math.sin(ph) * 0.2;
      t[I.root + 1] += Math.abs(Math.cos(ph)) * 0.022 - 0.01;
      t[I.chest + 1] += Math.sin(ph) * 0.05;
    }
  }
}
