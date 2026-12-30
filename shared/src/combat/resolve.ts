import {
  ENERGY_MAX, MAX_JUGGLE, MIN_COMBO_SCALE, PARRY_WINDOW, STAGE_HALF_WIDTH, THROW_RANGE, THROW_TECH_WINDOW,
} from '../constants';
import type { AttackLevel, Element, FighterState, MoveDef, MoveType } from '../types';
import { activeHitboxes, boxCenter, currentMove, hurtboxes, isInvulnerable, overlap } from './boxes';
import { emit, type SimCtx } from './context';
import { BTN, hasBtn } from '../input';
import { startMove } from './fighter';

export interface HitData {
  guardDamage?: number;
  damage: number;
  chip: number;
  hitstun: number;
  blockstun: number;
  hitstop: number;
  knockback: number;
  launch?: number;
  knockdown?: boolean;
  level: AttackLevel;
  element: Element;
  moveType: MoveType;
  heavy: boolean;
  juggle: number;
  ultimate?: boolean;
}

export type HitResult = 'none' | 'hit' | 'block' | 'parry' | 'armor' | 'counter';

function fromMove(m: MoveDef): HitData {
  return {
    damage: m.damage, chip: m.chip ?? (m.type === 'special' ? Math.round(m.damage * 0.1) : 0),
    hitstun: m.hitstun, blockstun: m.blockstun, hitstop: m.hitstop ?? 7, knockback: m.knockback,
    launch: m.launch, knockdown: m.knockdown, level: m.level, element: m.element, moveType: m.type,
    heavy: m.type === 'heavy' || m.damage >= 85, juggle: m.juggle ?? 1, ultimate: m.type === 'ultimate', guardDamage: m.guardDamage,
  };
}

function isBlocking(d: FighterState, level: AttackLevel): boolean {
  if (level === 'unblockable') return false;
  // guarda aérea: segurar defesa no ar bloqueia qualquer golpe (exceto agarrões)
  if (!d.grounded) return d.airGuard && (d.state === 'jump' || d.state === 'block');
  if (d.state !== 'block') return false;
  if (level === 'low' && !d.crouching) return false;
  if (level === 'overhead' && d.crouching) return false;
  return true;
}

function inCounterStance(ctx: SimCtx, d: FighterState): MoveDef | null {
  const m = currentMove(d, ctx.defs[d.idx]);
  if (!m?.counterStance) return null;
  return d.moveFrame >= m.counterStance.start && d.moveFrame <= m.counterStance.end ? m : null;
}

function comboScale(hits: number, ultimate: boolean): number {
  const sc = 1 - 0.1 * Math.max(0, hits - 1);
  return Math.max(ultimate ? 0.55 : MIN_COMBO_SCALE, sc);
}

/** Aplica um acerto de `a` em `d`. Fonte da verdade de dano, defesa, parry, armadura e reação. */
export function applyHit(ctx: SimCtx, a: FighterState, d: FighterState, h: HitData, source: 'melee' | 'projectile' | 'cinematic',
  at: { x: number; y: number; z: number }): HitResult {
  const s = ctx.s;
  const adef = ctx.defs[a.idx];
  const ddef = ctx.defs[d.idx];

  if (d.state === 'knockback' && d.juggle >= MAX_JUGGLE && source !== 'cinematic') return 'none';

  // postura de contra-ataque
  if (source === 'melee') {
    const cs = inCounterStance(ctx, d);
    if (cs && cs.counterStance) {
      const follow = ddef.moves[cs.counterStance.followUp];
      if (follow) {
        d.facing = a.x >= d.x ? 1 : -1;
        startMove(ctx, d, follow);
        d.invuln = 10;
        a.state = 'stunned';
        a.stun = 20;
        a.moveId = null;
        s.hitstop = Math.max(s.hitstop, 12);
        emit(ctx, { t: 'counterStance', f: s.frame, fighter: d.idx });
        return 'counter';
      }
    }
  }

  const dir: 1 | -1 = d.x > a.x ? 1 : d.x < a.x ? -1 : a.facing;

  // defesa / parry
  if (source !== 'cinematic' && isBlocking(d, h.level)) {
    if (s.frame - d.lastBlockPress <= PARRY_WINDOW && d.stun === 0) {
      d.stats.parries++;
      d.energy = Math.min(ENERGY_MAX, d.energy + 10 * ddef.stats.energyGain);
      if (source === 'melee') {
        a.state = 'stunned';
        a.stun = 24;
        a.moveId = null;
        a.vx = -dir * 0.04;
      }
      s.hitstop = Math.max(s.hitstop, 10);
      emit(ctx, { t: 'parry', f: s.frame, defender: d.idx, x: at.x, y: at.y, z: at.z });
      return 'parry';
    }
    const chip = h.moveType === 'special' || h.moveType === 'ultimate' ? h.chip : 0;
    d.hp = Math.max(h.ultimate ? 0 : 1, d.hp - Math.round(chip * ddef.stats.defMul));
    if (d.hp <= 0) d.ko = true;
    d.stun = h.blockstun;
    d.stateFrame = 0;
    if (d.state !== 'stunned') d.state = 'block';
    d.stats.blocks++;
    d.guard -= h.damage * 0.22 * (h.guardDamage ?? 1);
    if (!d.grounded) { d.state = 'block'; }
    let guardBreak = false;
    if (d.guard <= 0) {
      guardBreak = true;
      d.state = 'stunned';
      d.stun = 75;
      d.guard = ddef.stats.guardMax;
      emit(ctx, { t: 'guardBreak', f: s.frame, defender: d.idx });
    }
    d.vx = dir * h.knockback * 0.9;
    if (source === 'melee' && Math.abs(d.x) >= STAGE_HALF_WIDTH - 0.1) a.vx = -dir * h.knockback * 0.8;
    a.energy = Math.min(ENERGY_MAX, a.energy + 2 * adef.stats.energyGain);
    d.energy = Math.min(ENERGY_MAX, d.energy + 3 * ddef.stats.energyGain);
    if (source === 'melee') a.moveBlocked = true;
    s.hitstop = Math.max(s.hitstop, Math.round(h.hitstop * 0.7));
    emit(ctx, { t: 'block', f: s.frame, defender: d.idx, x: at.x, y: at.y, z: at.z, guardBreak, element: h.element });
    return 'block';
  }

  const counter = (d.state === 'attack' || d.state === 'special') && d.moveId !== null &&
    d.moveFrame <= (currentMove(d, ddef)?.startup ?? 0);
  const power = a.powerTime > 0 ? 1.2 : 1;
  let dmg = Math.round(h.damage * adef.stats.dmgMul * ddef.stats.defMul * power *
    comboScale(d.comboTaken, !!h.ultimate || source === 'cinematic') * (counter ? 1.2 : 1));

  // escudo absorve antes da vida
  if (d.shieldHp > 0 && !h.ultimate && source !== 'cinematic') {
    const absorbed = Math.min(d.shieldHp, dmg);
    d.shieldHp -= absorbed;
    dmg -= absorbed;
    if (d.shieldHp <= 0) { d.shieldTime = 0; }
    if (dmg <= 0) {
      s.hitstop = Math.max(s.hitstop, 6);
      emit(ctx, { t: 'armor', f: s.frame, defender: d.idx, x: at.x, y: at.y, z: at.z });
      if (source === 'melee') a.moveBlocked = true;
      return 'armor';
    }
  }

  // armadura
  const dm = currentMove(d, ddef);
  if (dm?.armor && d.armorHits > 0 && d.moveFrame >= dm.armor[0] && d.moveFrame <= dm.armor[1] && h.moveType !== 'throw' && !h.ultimate && source !== 'cinematic') {
    d.armorHits--;
    const ad = Math.round(dmg * 0.6);
    d.hp = Math.max(0, d.hp - ad);
    a.stats.damageDealt += ad;
    if (d.hp <= 0) d.ko = true;
    s.hitstop = Math.max(s.hitstop, h.hitstop);
    if (source === 'melee') a.moveHit = true;
    emit(ctx, { t: 'armor', f: s.frame, defender: d.idx, x: at.x, y: at.y, z: at.z });
    if (!d.ko) return 'armor';
  }

  d.hp = Math.max(0, d.hp - dmg);
  d.comboTaken++;
  d.comboDamageTaken += dmg;
  a.comboDealt = d.comboTaken;
  a.stats.damageDealt += dmg;
  a.stats.hitsLanded++;
  a.stats.maxCombo = Math.max(a.stats.maxCombo, a.comboDealt);
  if (counter) { a.stats.counterHits++; d.counterHitFlash = 30; }
  // golpes supremos não recarregam a energia de quem os usa
  if (!h.ultimate && source !== 'cinematic') a.energy = Math.min(ENERGY_MAX, a.energy + Math.max(2.5, dmg * 0.075) * adef.stats.energyGain);
  d.energy = Math.min(ENERGY_MAX, d.energy + dmg * 0.05 * ddef.stats.energyGain);
  if (source === 'melee') a.moveHit = true;

  if (source !== 'cinematic') {
    d.moveId = null;
    d.moveFrame = 0;
    d.heldBy = -1;
    const wasAir = !d.grounded;
    const airborne = wasAir || (h.launch ?? 0) > 0 || !!h.knockdown || d.hp <= 0;
    if (airborne) {
      d.state = 'knockback';
      d.grounded = false;
      d.y = Math.max(d.y, 0.02);
      d.vy = d.hp <= 0 ? 0.16 : Math.max(h.launch ?? 0, wasAir ? 0.085 : 0.1) * (wasAir ? Math.max(0.55, 1 - d.juggle * 0.1) : 1);
      d.vx = dir * (h.knockback + 0.025);
      d.juggle += h.juggle;
      d.knockdownPending = !!h.knockdown;
    } else {
      d.state = 'hitstun';
      d.stun = Math.max(6, h.hitstun - Math.floor(d.comboTaken / 4) * 2) + (counter ? 6 : 0);
      d.vx = dir * h.knockback;
      d.crouching = false;
      if (source === 'melee' && Math.abs(d.x) >= STAGE_HALF_WIDTH - 0.1) a.vx = -dir * h.knockback * 0.8;
    }
    d.stateFrame = 0;
  }
  if (d.hp <= 0) d.ko = true;
  s.hitstop = Math.max(s.hitstop, h.hitstop + (counter ? 3 : 0));
  emit(ctx, {
    t: 'hit', f: s.frame, attacker: a.idx, x: at.x, y: at.y, z: at.z, damage: dmg, heavy: h.heavy, counter,
    element: h.element, combo: d.comboTaken, ultimate: !!h.ultimate || source === 'cinematic',
    projectile: source === 'projectile', launch: (h.launch ?? 0) > 0 || !!h.knockdown,
  });
  return 'hit';
}

/** Detecta golpes corpo a corpo neste frame (permite trocas simultâneas). */
export function resolveMelee(ctx: SimCtx): void {
  const s = ctx.s;
  const pending: { a: FighterState; d: FighterState; m: MoveDef; group: number; at: { x: number; y: number; z: number } }[] = [];
  for (const a of s.fighters) {
    if (a.state !== 'attack' && a.state !== 'special' && a.state !== 'ultimate') continue;
    const m = currentMove(a, ctx.defs[a.idx]);
    if (!m || !m.hitboxes.length) continue;
    const d = s.fighters[1 - a.idx];
    const ddef = ctx.defs[d.idx];
    if (isInvulnerable(d, ddef)) {
      checkPerfectDodge(ctx, a, d, m, s.frame - a.moveFrame);
      continue;
    }
    const hurt = hurtboxes(d, ddef);
    if (!hurt.length) continue;
    for (const hb of activeHitboxes(a, m, d.z)) {
      const hit = hurt.find((h) => overlap(hb.box, h));
      if (hit) { pending.push({ a, d, m, group: hb.group, at: boxCenter(hb.box, hit) }); break; }
    }
  }
  for (const p of pending) {
    p.a.hitGroups |= 1 << p.group;
    const res = applyHit(ctx, p.a, p.d, fromMove(p.m), 'melee', p.at);
    if (res === 'hit' && p.m.cinematic && !p.d.ko && p.a.state === 'ultimate') startCinematic(ctx, p.a, p.d, p.m);
  }
}

/**
 * Esquiva perfeita: um golpe que teria acertado nos primeiros frames da esquiva
 * deixa o atacante em câmera lenta e recompensa o defensor com energia.
 */
export function checkPerfectDodge(ctx: SimCtx, a: FighterState, d: FighterState, m: MoveDef | null, key: number): void {
  const s = ctx.s;
  if (d.state !== 'dodge' || d.stateFrame > 8 || d.perfectDodgeKey === key) return;
  const ddef = ctx.defs[d.idx];
  const hurt = hurtboxes(d, ddef);
  let hitPos: { x: number; y: number; z: number } | null = null;
  if (m) {
    for (const hb of activeHitboxes(a, m, d.z)) {
      const h = hurt.find((x) => overlap(hb.box, x));
      if (h) { hitPos = boxCenter(hb.box, h); break; }
    }
  } else hitPos = { x: d.x, y: d.y + 1, z: d.z };
  if (!hitPos) return;
  d.perfectDodgeKey = key;
  d.energy = Math.min(ENERGY_MAX, d.energy + 15 * ddef.stats.energyGain);
  a.slowTime = 48;
  emit(ctx, { t: 'perfectDodge', f: s.frame, fighter: d.idx, x: hitPos.x, y: hitPos.y, z: hitPos.z });
}

export function resolveThrows(ctx: SimCtx): void {
  const s = ctx.s;
  for (const a of s.fighters) {
    if (a.state !== 'throw' || a.moveHit) continue;
    const m = currentMove(a, ctx.defs[a.idx]);
    if (!m || a.moveFrame <= m.startup || a.moveFrame > m.startup + m.active) continue;
    const d = s.fighters[1 - a.idx];
    const air = !!m.airOnly;
    const free = (air ? !d.grounded && Math.abs(d.y - a.y) < 0.9 : d.grounded) && !isInvulnerable(d, ctx.defs[d.idx]) &&
      !['knockdown', 'getup', 'thrown', 'knockback', 'hitstun'].includes(d.state) && !(d.state === 'block' && d.stun > 0);
    if (!free) continue;
    const range = m.throwRange ?? THROW_RANGE;
    if (Math.abs(d.x - a.x) > range + 0.1 || Math.abs(d.z - a.z) > 0.65) continue;
    if (d.state === 'throw' && d.moveFrame <= (currentMove(d, ctx.defs[d.idx])?.startup ?? 0) + 2) {
      // arremessos simultâneos: ambos se soltam
      emit(ctx, { t: 'throwTech', f: s.frame, x: (a.x + d.x) / 2, y: 1.1 });
      a.state = 'stunned'; a.stun = 10; a.moveId = null;
      d.state = 'stunned'; d.stun = 10; d.moveId = null;
      continue;
    }
    a.moveHit = true;
    a.facing = d.x >= a.x ? 1 : -1;
    // segurar para trás no momento do agarrão arremessa para trás
    a.throwDir = hasBtn(ctx.inputs[a.idx], a.facing === 1 ? BTN.LEFT : BTN.RIGHT) ? -1 : 1;
    d.state = 'thrown';
    d.stateFrame = 0;
    d.heldBy = a.idx;
    d.moveId = null;
    d.vx = 0; d.vy = 0; d.vz = 0;
    d.crouching = false;
    d.stun = THROW_TECH_WINDOW;
    emit(ctx, { t: 'throw', f: s.frame, attacker: a.idx });
  }
}

// ------------------------------------------------------------------ cinemática do supremo

export function startCinematic(ctx: SimCtx, a: FighterState, d: FighterState, m: MoveDef): void {
  const s = ctx.s;
  const c = m.cinematic!;
  s.cinematic = { owner: a.idx, target: d.idx, moveId: m.id, frame: 0, duration: c.duration, hitsDone: 0 };
  d.state = 'thrown';
  d.heldBy = a.idx;
  d.stateFrame = 0;
  d.vx = d.vy = d.vz = 0;
  a.vx = a.vy = a.vz = 0;
  emit(ctx, { t: 'cinematicStart', f: s.frame, owner: a.idx, target: d.idx, moveId: m.id, style: c.style });
}

export function updateCinematic(ctx: SimCtx): void {
  const s = ctx.s;
  const cin = s.cinematic!;
  const a = s.fighters[cin.owner];
  const d = s.fighters[cin.target];
  const m = ctx.defs[a.idx].moves[cin.moveId];
  const c = m.cinematic!;
  cin.frame++;
  d.stateFrame++;
  a.stateFrame++;
  // mantém o alvo preso à frente do atacante
  d.x = Math.max(-STAGE_HALF_WIDTH, Math.min(STAGE_HALF_WIDTH, a.x + a.facing * 0.95));
  d.z = a.z;
  if (c.style === 'slam') d.y = cin.frame < 30 ? Math.min(1.2, cin.frame * 0.05) : Math.max(0, d.y - 0.05);
  const hd = fromMove(m);
  const at = { x: d.x - a.facing * 0.2, y: 1.15, z: d.z };
  const hitStart = 22;
  if (cin.hitsDone < c.hits && cin.frame === hitStart + cin.hitsDone * c.interval) {
    cin.hitsDone++;
    applyHit(ctx, a, d, { ...hd, damage: c.damagePerHit, hitstop: 0, heavy: cin.hitsDone % 3 === 0 }, 'cinematic', at);
  }
  const finalFrame = hitStart + c.hits * c.interval + 14;
  if (cin.frame === finalFrame) {
    applyHit(ctx, a, d, { ...hd, damage: c.finalDamage, hitstop: 14, heavy: true, launch: c.finalLaunch, knockdown: true }, 'cinematic', at);
  }
  if (cin.frame >= Math.max(c.duration, finalFrame + 16)) {
    s.cinematic = null;
    d.heldBy = -1;
    d.state = 'knockback';
    d.stateFrame = 0;
    d.grounded = false;
    d.y = Math.max(d.y, 0.05);
    d.vy = c.finalLaunch;
    d.vx = a.facing * 0.1;
    d.knockdownPending = true;
    d.juggle = MAX_JUGGLE;
    a.moveFrame = m.startup + m.active;
    emit(ctx, { t: 'cinematicEnd', f: s.frame, owner: a.idx });
  }
}
