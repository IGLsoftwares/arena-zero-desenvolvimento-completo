import { BTN } from '../input';
import type { Difficulty, FighterDef, FighterState, MoveDef, SimState } from '../types';

/**
 * IA de luta. Ela só enxerga o que um humano enxergaria: o estado visível do adversário
 * com atraso de reação (frames). Nunca lê as entradas do jogador nem prevê o futuro.
 */
export interface AIProfile {
  label: string;
  description: string;
  reaction: number;
  decisionInterval: number;
  blockChance: number;
  guessCorrect: number;
  comboChance: number;
  aggression: number;
  specialRate: number;
  antiAir: number;
  punish: number;
  dodgeProjectile: number;
  throwRate: number;
  mistakeRate: number;
  ultimateRate: number;
  /** aprendizado de padrões do jogador durante a partida (0..1) */
  adapt: number;
  /** escape de agarrões e rolamento de recuperação */
  techChance: number;
  guardCancel: number;
  airCombo: number;
  perfectDodge: number;
  /** recua e joga na defensiva com pouca vida */
  lowHpRetreat: number;
}

const P = (p: AIProfile) => p;
export const AI_PROFILES: Record<Difficulty, AIProfile> = {
  muito_facil: P({ label: 'Muito fácil', description: 'Ataca pouco e erra com frequência.', reaction: 40, decisionInterval: 30, blockChance: 0.05, guessCorrect: 0.4, comboChance: 0.1, aggression: 0.25, specialRate: 0.08, antiAir: 0.02, punish: 0.05, dodgeProjectile: 0.05, throwRate: 0.02, mistakeRate: 0.45, ultimateRate: 0.15, adapt: 0, techChance: 0, guardCancel: 0, airCombo: 0, perfectDodge: 0, lowHpRetreat: 0 }),
  facil: P({ label: 'Fácil', description: 'Usa golpes básicos e defende pouco.', reaction: 30, decisionInterval: 22, blockChance: 0.14, guessCorrect: 0.45, comboChance: 0.25, aggression: 0.35, specialRate: 0.15, antiAir: 0.1, punish: 0.12, dodgeProjectile: 0.1, throwRate: 0.05, mistakeRate: 0.3, ultimateRate: 0.25, adapt: 0.1, techChance: 0.1, guardCancel: 0, airCombo: 0, perfectDodge: 0, lowHpRetreat: 0.1 }),
  normal: P({ label: 'Normal', description: 'Alterna ataque e defesa.', reaction: 20, decisionInterval: 15, blockChance: 0.4, guessCorrect: 0.65, comboChance: 0.6, aggression: 0.5, specialRate: 0.3, antiAir: 0.35, punish: 0.4, dodgeProjectile: 0.3, throwRate: 0.15, mistakeRate: 0.14, ultimateRate: 0.5, adapt: 0.3, techChance: 0.3, guardCancel: 0.05, airCombo: 0.1, perfectDodge: 0.05, lowHpRetreat: 0.3 }),
  dificil: P({ label: 'Difícil', description: 'Faz combos e contra-ataques.', reaction: 13, decisionInterval: 10, blockChance: 0.66, guessCorrect: 0.8, comboChance: 0.85, aggression: 0.62, specialRate: 0.42, antiAir: 0.65, punish: 0.7, dodgeProjectile: 0.55, throwRate: 0.28, mistakeRate: 0.06, ultimateRate: 0.75, adapt: 0.6, techChance: 0.55, guardCancel: 0.2, airCombo: 0.4, perfectDodge: 0.15, lowHpRetreat: 0.5 }),
  extremo: P({ label: 'Extremo', description: 'Analisa padrões e pune erros.', reaction: 9, decisionInterval: 7, blockChance: 0.84, guessCorrect: 0.9, comboChance: 0.96, aggression: 0.7, specialRate: 0.5, antiAir: 0.85, punish: 0.9, dodgeProjectile: 0.75, throwRate: 0.38, mistakeRate: 0.02, ultimateRate: 0.95, adapt: 0.85, techChance: 0.75, guardCancel: 0.35, airCombo: 0.7, perfectDodge: 0.3, lowHpRetreat: 0.6 }),
  especialista: P({ label: 'Especialista', description: 'Estratégias avançadas, combos aéreos e adaptação total.', reaction: 8, decisionInterval: 6, blockChance: 0.9, guessCorrect: 0.93, comboChance: 0.98, aggression: 0.72, specialRate: 0.55, antiAir: 0.92, punish: 0.95, dodgeProjectile: 0.8, throwRate: 0.42, mistakeRate: 0.01, ultimateRate: 0.98, adapt: 1, techChance: 0.9, guardCancel: 0.5, airCombo: 0.9, perfectDodge: 0.45, lowHpRetreat: 0.7 }),
};

interface View {
  x: number; y: number; z: number;
  state: FighterState['state'];
  moveId: string | null;
  moveFrame: number;
  grounded: boolean;
  crouching: boolean;
  stun: number;
}

interface MoveInfo { reach: number; level: MoveDef['level']; startup: number; active: number; total: number; projectile: boolean }

interface PlanStep { bits: number; frames: number }

function analyze(def: FighterDef): Record<string, MoveInfo> {
  const out: Record<string, MoveInfo> = {};
  for (const m of Object.values(def.moves)) {
    let reach = 0;
    for (const h of m.hitboxes) reach = Math.max(reach, h.x + h.w / 2);
    out[m.id] = { reach, level: m.level, startup: m.startup, active: m.active, total: m.startup + m.active + m.recovery, projectile: !!m.projectile };
  }
  return out;
}

export class AIBrain {
  private views: View[] = [];
  private plan: PlanStep[] = [];
  private nextDecision = 0;
  private holdBlock = 0;
  private blockCrouch = false;
  private lastThreat = '';
  private lastComboKey = '';
  private comboCommitted = false;
  private oppBlockCount = 0;
  private seed: number;
  private oppInfo: Record<string, MoveInfo>;
  private seenProjectiles = new Map<number, number>();
  /** padrões observados do adversário (decaem com o tempo) */
  private habit = { low: 1, high: 1, jumps: 0, throws: 0 };
  private lastHabitKey = '';
  private techDone = '';
  private gcDone = '';

  constructor(readonly idx: 0 | 1, readonly profile: AIProfile, private defs: [FighterDef, FighterDef], seed = 7) {
    this.seed = seed >>> 0 || 7;
    this.oppInfo = analyze(defs[1 - idx]);
  }

  private rnd(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private chance(p: number): boolean { return this.rnd() < p; }

  private slotMove(slot: keyof FighterDef['slots']): MoveDef | undefined {
    const id = this.defs[this.idx].slots[slot];
    return id ? this.defs[this.idx].moves[id] : undefined;
  }

  private specials(me: FighterState): { m: MoveDef; btn: number; i: number }[] {
    const out: { m: MoveDef; btn: number; i: number }[] = [];
    (['S1', 'S2', 'S3'] as const).forEach((slot, i) => {
      const m = this.slotMove(slot);
      if (m && me.cooldowns[i] <= 0 && (m.energyCost ?? 0) <= me.energy) out.push({ m, btn: [BTN.S1, BTN.S2, BTN.S3][i], i });
    });
    return out;
  }

  private press(bits: number, hold = 1, extra: PlanStep[] = []): void {
    this.plan = [{ bits, frames: hold }, { bits: 0, frames: 1 }, ...extra];
  }

  think(s: SimState): number {
    const me = s.fighters[this.idx];
    const op = s.fighters[1 - this.idx];
    this.views.push({ x: op.x, y: op.y, z: op.z, state: op.state, moveId: op.moveId, moveFrame: op.moveFrame, grounded: op.grounded, crouching: op.crouching, stun: op.stun });
    if (this.views.length > 60) this.views.shift();
    const ov = this.views[Math.max(0, this.views.length - 1 - this.profile.reaction)];

    if (s.phase !== 'fight' || s.cinematic) { this.plan = []; this.holdBlock = 0; return 0; }
    this.observe(op, s);
    if (s.hitstop > 0 || s.superFreeze > 0) return this.current(me);
    const prof = this.profile;
    // escapar de agarrão
    if (me.state === 'thrown' && me.stateFrame <= 6 && this.techDone !== `t${s.frame - me.stateFrame}`) {
      this.techDone = `t${s.frame - me.stateFrame}`;
      if (this.chance(prof.techChance + prof.adapt * Math.min(0.3, this.habit.throws * 0.05))) return BTN.LIGHT | BTN.BLOCK;
    }
    // rolamento de recuperação ao cair
    if (me.state === 'knockback' && me.vy < 0 && me.y < 0.7 && !me.ko && this.techDone !== `k${s.frame - me.stateFrame}`) {
      this.techDone = `k${s.frame - me.stateFrame}`;
      if (this.chance(prof.techChance)) return BTN.DODGE;
    }
    // contra de guarda sob pressão
    if (me.state === 'block' && me.stun > 3 && me.energy >= 25 && this.gcDone !== `g${s.frame - me.stateFrame}`) {
      this.gcDone = `g${s.frame - me.stateFrame}`;
      if (this.chance(prof.guardCancel)) { this.holdBlock = 0; return BTN.DODGE; }
    }
    // despertar com pouca vida
    if (!me.awakenUsed && me.hp <= me.maxHp * 0.5 && me.energy >= 50 && (me.state === 'idle' || me.state === 'walk') && this.chance(prof.ultimateRate * 0.02)) {
      this.press(BTN.S1 | BTN.S2);
      return this.current(me);
    }

    const fwd = me.facing === 1 ? BTN.RIGHT : BTN.LEFT;
    const back = me.facing === 1 ? BTN.LEFT : BTN.RIGHT;
    const dist = Math.abs(ov.x - me.x);
    const dz = ov.z - me.z;
    const p = this.profile;
    if (ov.state === 'block') this.oppBlockCount = Math.min(30, this.oppBlockCount + 0.05);
    else this.oppBlockCount = Math.max(0, this.oppBlockCount - 0.01);

    // ---- continuação de combo (o próprio estado é conhecido)
    if ((me.state === 'attack' || me.state === 'special') && me.moveId) {
      const m = this.defs[this.idx].moves[me.moveId];
      const key = `${me.moveId}:${s.frame - me.moveFrame}`;
      if (me.moveHit && key !== this.lastComboKey && me.moveFrame > m.startup) {
        this.lastComboKey = key;
        this.comboCommitted = this.chance(p.comboChance);
        if (this.comboCommitted) {
          const specials = this.specials(me);
          if (me.energy >= 100 && m.cancel?.includes('ultimate') && this.chance(p.ultimateRate * 0.8)) { this.press(BTN.ULT); return this.current(me); }
          if (m.slot === 'L2' && this.chance(p.airCombo)) { this.press(back | BTN.HEAVY); return this.current(me); }
          if (m.slot === 'BH' && this.chance(p.airCombo + 0.2)) {
            this.plan = [{ bits: BTN.JUMP | fwd, frames: 1 }, { bits: fwd, frames: 7 }, { bits: BTN.LIGHT, frames: 1 }, { bits: 0, frames: 6 }, { bits: BTN.LIGHT, frames: 1 }, { bits: 0, frames: 6 }, { bits: BTN.HEAVY, frames: 1 }, { bits: 0, frames: 2 }];
            return this.current(me);
          }
          if ((m.slot === 'L1' || m.slot === 'L2') && m.chainNext) { this.press(BTN.LIGHT); return this.current(me); }
          if (m.cancel?.includes('special') && specials.length) {
            const melee = specials.filter((x) => x.m.hitboxes.length || x.m.projectile);
            const pick = (melee.length ? melee : specials)[Math.floor(this.rnd() * (melee.length || specials.length))];
            this.press(pick.btn);
            return this.current(me);
          }
          if (m.cancel?.includes('heavy')) { this.press(BTN.HEAVY); return this.current(me); }
        }
      }
      return this.current(me);
    }
    if (!me.grounded && this.plan.length) return this.current(me);

    const actionable = ['idle', 'walk', 'run', 'crouch', 'block', 'jump'].includes(me.state) && !(me.state === 'block' && me.stun > 0);
    if (!actionable) { return this.holdBlock > 0 ? this.blockBits() : 0; }

    // ---- defesa contra golpes visíveis
    if (ov.moveId && (ov.state === 'attack' || ov.state === 'special' || ov.state === 'ultimate' || ov.state === 'throw')) {
      const info = this.oppInfo[ov.moveId];
      const threatKey = `${ov.moveId}:${s.frame - ov.moveFrame}`;
      if (info && threatKey !== this.lastThreat && ov.moveFrame <= info.startup + info.active && info.reach + 0.45 >= dist && Math.abs(dz) < 1.0 && me.grounded) {
        this.lastThreat = threatKey;
        if (info.level === 'unblockable') {
          if (this.chance(p.blockChance * 0.6)) { this.plan = [{ bits: BTN.DODGE | BTN.UP, frames: 1 }, { bits: 0, frames: 2 }]; return this.current(me); }
        } else if (this.chance(p.perfectDodge) && me.dodgeCooldown <= 0) {
          this.plan = [{ bits: BTN.DODGE | (me.z > 0 ? BTN.UP : BTN.DOWN), frames: 1 }, { bits: 0, frames: 3 }];
          return this.current(me);
        } else if (this.chance(p.blockChance)) {
          const lowRatio = this.habit.low / (this.habit.low + this.habit.high);
          const bias = p.adapt * 0.3 * (info.level === 'low' ? lowRatio - 0.5 : 0.5 - lowRatio);
          const right = this.chance(Math.min(0.98, p.guessCorrect + bias));
          this.blockCrouch = info.level === 'low' ? right : info.level === 'overhead' ? !right : this.chance(0.3);
          this.holdBlock = info.total - ov.moveFrame + 14;
          this.plan = [];
        }
      }
    }
    // projéteis visíveis há tempo suficiente
    for (const pr of s.projectiles) {
      if (pr.owner === this.idx) continue;
      const first = this.seenProjectiles.get(pr.id) ?? s.frame;
      this.seenProjectiles.set(pr.id, first);
      if (s.frame - first < p.reaction) continue;
      const toward = (pr.x - me.x) * pr.facing < 0 || pr.behavior === 'pillar' || pr.behavior === 'rain' || pr.behavior === 'beam';
      if (!toward || Math.abs(pr.x - me.x) > 3.2 || Math.abs(pr.z - me.z) > 1.1) continue;
      if (this.holdBlock > 0) break;
      const key = `p${pr.id}`;
      if (key === this.lastThreat) break;
      this.lastThreat = key;
      if (pr.behavior === 'linear' && this.chance(p.dodgeProjectile)) {
        const dir = me.z > 0.7 ? BTN.UP : me.z < -0.7 ? BTN.DOWN : (this.chance(0.5) ? BTN.UP : BTN.DOWN);
        this.plan = [{ bits: BTN.DODGE | dir, frames: 1 }, { bits: 0, frames: 3 }];
      } else if (this.chance(p.blockChance)) {
        this.blockCrouch = pr.behavior === 'ground' && this.chance(p.guessCorrect) ? this.isLowProjectile(pr.moveId) : false;
        this.holdBlock = 34;
        this.plan = [];
      }
      break;
    }
    if (this.seenProjectiles.size > 64) this.seenProjectiles.clear();
    if (this.holdBlock > 0) { this.holdBlock--; return this.blockBits(); }

    // ---- antiaéreo
    if (!ov.grounded && ov.state === 'jump' && dist < 2.8 && me.grounded && this.chance((p.antiAir + p.adapt * Math.min(0.4, this.habit.jumps * 0.04)) / 6)) {
      const up = this.specials(me).find((x) => x.m.invuln && x.m.launch);
      this.press(up ? up.btn : back | BTN.HEAVY);
      return this.current(me);
    }

    // ---- punição de golpe em recuperação
    if (ov.moveId && (ov.state === 'attack' || ov.state === 'special' || ov.state === 'ultimate')) {
      const info = this.oppInfo[ov.moveId];
      if (info && ov.moveFrame > info.startup + info.active && dist < 1.7 && Math.abs(dz) < 0.5 && this.chance(p.punish / 4)) {
        if (me.energy >= 100 && this.chance(p.ultimateRate)) this.press(BTN.ULT);
        else this.press(this.chance(0.5) ? BTN.HEAVY : BTN.LIGHT);
        return this.current(me);
      }
    }
    if (ov.state === 'stunned' && dist < 1.8 && this.chance(p.punish / 3)) {
      this.press(me.energy >= 100 && this.chance(p.ultimateRate) ? BTN.ULT : BTN.HEAVY);
      return this.current(me);
    }

    if (this.plan.length) return this.current(me);
    if (s.frame < this.nextDecision) return 0;
    this.nextDecision = s.frame + p.decisionInterval + Math.floor(this.rnd() * p.decisionInterval);

    // ---- neutro
    if (this.chance(p.mistakeRate)) { this.plan = [{ bits: 0, frames: 10 + Math.floor(this.rnd() * 20) }]; return 0; }
    const cls = this.defs[this.idx].classId;
    const lowHp = me.hp < me.maxHp * 0.3 && this.chance(p.lowHpRetreat);
    const zoner = cls === 'mago' || cls === 'invocador' || lowHp;
    const want = zoner ? 4.2 : 1.25;
    const zBits = dz < -0.35 ? BTN.UP : dz > 0.35 ? BTN.DOWN : 0;
    const specials = this.specials(me);

    if (me.energy >= 100 && this.chance(p.ultimateRate * 0.35)) {
      const ult = this.slotMove('ULT');
      const beamy = !!ult?.projectile;
      if ((beamy && Math.abs(dz) < 0.6) || dist < 1.6) { this.press(BTN.ULT); return this.current(me); }
    }

    if (dist > want + 0.9) {
      const ranged = specials.filter((x) => x.m.projectile && x.m.projectile.behavior !== 'turret' && x.m.projectile.behavior !== 'orbit');
      if (ranged.length && this.chance(p.specialRate * (zoner ? 1.8 : 0.7))) {
        this.press(ranged[Math.floor(this.rnd() * ranged.length)].btn);
      } else if (!zoner && this.chance(p.aggression * 0.25)) {
        this.plan = [{ bits: BTN.JUMP | fwd, frames: 4 }, { bits: fwd, frames: 18 }, { bits: BTN.HEAVY, frames: 1 }, { bits: 0, frames: 4 }];
      } else if (this.chance(p.aggression * 0.5) && !zoner) {
        this.plan = [{ bits: fwd, frames: 1 }, { bits: 0, frames: 1 }, { bits: fwd | zBits, frames: 20 + Math.floor(this.rnd() * 18) }];
      } else {
        const support = specials.filter((x) => x.m.buff || (x.m.projectile && (x.m.projectile.behavior === 'turret' || x.m.projectile.behavior === 'orbit')));
        if (support.length && this.chance(p.specialRate * 0.6)) this.press(support[0].btn);
        else this.plan = [{ bits: fwd | zBits, frames: 14 + Math.floor(this.rnd() * 18) }];
      }
      return this.current(me);
    }
    if (zoner && dist < want - 1.4) {
      if (this.chance(0.25) && me.dodgeCooldown <= 0) this.press(BTN.DODGE);
      else if (dist < 1.4 && this.chance(p.aggression)) this.press(this.chance(0.5) ? BTN.LIGHT : BTN.HEAVY);
      else this.plan = [{ bits: back | zBits, frames: 16 + Math.floor(this.rnd() * 14) }];
      return this.current(me);
    }

    // personagens de longa distância: na média distância usam magias, não golpes corpo a corpo
    if (zoner && dist > 2.2) {
      const ranged = specials.filter((x) => x.m.projectile && x.m.projectile.behavior !== 'orbit');
      if (ranged.length && this.chance(0.35 + p.specialRate)) this.press(ranged[Math.floor(this.rnd() * ranged.length)].btn);
      else if (this.chance(0.5)) this.plan = [{ bits: back | zBits, frames: 10 + Math.floor(this.rnd() * 10) }];
      else this.plan = [{ bits: zBits, frames: 8 }];
      return this.current(me);
    }
    // a curta distância
    if (Math.abs(dz) > 0.45 && this.chance(0.6)) {
      this.plan = [{ bits: zBits, frames: 10 }];
      return this.current(me);
    }
    const r = this.rnd();
    if (this.oppBlockCount > 3 && dist < 1.1 && this.chance(p.throwRate * 2)) {
      this.press(BTN.LIGHT | BTN.BLOCK);
    } else if (r < p.aggression * 0.55) {
      const roll = this.rnd();
      if (roll < 0.36) this.press(BTN.LIGHT);
      else if (roll < 0.52) this.press(BTN.CROUCH | BTN.LIGHT, 1, [{ bits: 0, frames: 2 }]);
      else if (roll < 0.62) this.press(fwd | BTN.LIGHT);
      else if (roll < 0.72 && ov.crouching) this.press(fwd | BTN.HEAVY);
      else if (roll < 0.86) this.press(BTN.HEAVY);
      else if (roll < 0.93) this.plan = [{ bits: BTN.HEAVY, frames: 22 }, { bits: 0, frames: 2 }];
      else this.press(BTN.CROUCH | BTN.HEAVY);
    } else if (r < p.aggression * 0.55 + p.specialRate * 0.4 && specials.length) {
      this.press(specials[Math.floor(this.rnd() * specials.length)].btn);
    } else if (r < 0.8) {
      this.plan = [{ bits: (this.chance(0.5) ? back : fwd) | zBits, frames: 8 + Math.floor(this.rnd() * 12) }];
    } else if (me.dodgeCooldown <= 0 && this.chance(0.3)) {
      this.press(BTN.DODGE | (this.chance(0.5) ? BTN.UP : BTN.DOWN));
    } else {
      this.plan = [{ bits: 0, frames: 8 }];
    }
    return this.current(me);
  }

  /** Registra hábitos visíveis do adversário (com atraso humano já aplicado pela visão). */
  private observe(op: FighterState, s: SimState): void {
    const h = this.habit;
    const decay = 0.9995;
    h.low *= decay; h.high *= decay; h.jumps *= decay; h.throws *= decay;
    if (!op.moveId) return;
    const key = `${op.moveId}:${s.frame - op.moveFrame}`;
    if (key === this.lastHabitKey) return;
    this.lastHabitKey = key;
    const info = this.oppInfo[op.moveId];
    if (!info) return;
    if (info.level === 'low') h.low += 1;
    else if (info.level === 'overhead' || info.level === 'high') h.high += 1;
    if (info.level === 'unblockable') h.throws += 1;
    if (!op.grounded) h.jumps += 1;
  }

  private isLowProjectile(moveId: string): boolean {
    return this.defs[1 - this.idx].moves[moveId]?.level === 'low';
  }

  private blockBits(): number {
    return BTN.BLOCK | (this.blockCrouch ? BTN.CROUCH : 0);
  }

  private current(me: FighterState): number {
    void me;
    while (this.plan.length && this.plan[0].frames <= 0) this.plan.shift();
    if (!this.plan.length) return this.holdBlock > 0 ? this.blockBits() : 0;
    const step = this.plan[0];
    step.frames--;
    return step.bits;
  }
}
