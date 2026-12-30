import {
  BUFFER_WINDOW, DEPTH_LIMIT, DOUBLE_TAP_WINDOW, ENERGY_MAX, GRAVITY, GUARD_REGEN,
  STAGE_HALF_WIDTH, SUPER_FREEZE_FRAMES, THROW_TECH_WINDOW,
} from '../constants';
import { BTN, hasBtn } from '../input';
import type { FighterState, MoveDef } from '../types';
import { currentMove } from './boxes';
import { emit, type SimCtx } from './context';
import { spawnProjectiles } from './projectiles';

const SPECIAL_SLOTS = [['S1', BTN.S1, 0], ['S2', BTN.S2, 1], ['S3', BTN.S3, 2]] as const;

// ------------------------------------------------------------------ buffer de entradas

/** Registra os botões pressionados neste frame. Durante hitstop as entradas são acumuladas no último slot. */
export function bufferInput(f: FighterState, input: number, frozen: boolean): number {
  const pressed = input & ~f.prevInput;
  f.prevInput = input;
  if (frozen) {
    f.buffer[f.buffer.length - 1] |= pressed;
  } else {
    f.buffer.push(pressed);
    while (f.buffer.length > BUFFER_WINDOW) f.buffer.shift();
  }
  return pressed;
}

function buffered(f: FighterState, btn: number): boolean {
  for (const b of f.buffer) if (b & btn) return true;
  return false;
}

function consume(f: FighterState, btn: number): void {
  for (let i = 0; i < f.buffer.length; i++) f.buffer[i] &= ~btn;
}

// ------------------------------------------------------------------ transições

export function toNeutral(ctx: SimCtx, f: FighterState): void {
  f.state = f.grounded ? (f.crouching ? 'crouch' : 'idle') : 'jump';
  f.stateFrame = 0;
  f.stun = 0;
  f.moveId = null;
  f.moveFrame = 0;
  f.heldBy = -1;
  if (f.grounded) {
    f.comboTaken = 0;
    f.comboDamageTaken = 0;
    f.juggle = 0;
    ctx.s.fighters[1 - f.idx].comboDealt = 0;
  }
}

export function startMove(ctx: SimCtx, f: FighterState, m: MoveDef): void {
  const s = ctx.s;
  const def = ctx.defs[f.idx];
  f.moveId = m.id;
  f.moveFrame = 0;
  f.moveHit = false;
  f.moveBlocked = false;
  f.hitGroups = 0;
  f.stateFrame = 0;
  // armadura absorve um único acerto por golpe
  f.armorHits = m.armor ? 1 : 0;
  f.state = m.type === 'ultimate' ? 'ultimate' : m.type === 'special' ? 'special' : m.type === 'throw' ? 'throw' : 'attack';
  if (m.energyCost) f.energy = Math.max(0, f.energy - m.energyCost);
  const slotIdx: number = m.slot === 'S1' ? 0 : m.slot === 'S2' ? 1 : m.slot === 'S3' ? 2 : -1;
  if (slotIdx >= 0 && m.cooldown) f.cooldowns[slotIdx] = m.cooldown;
  if (f.grounded) { f.vx *= 0.3; f.vz = 0; }
  f.chargeFrames = 0;
  if (m.slot === 'AWK') {
    f.awakenUsed = true;
    s.superFreeze = 36;
    s.superOwner = f.idx;
  }
  if (m.type === 'special') f.stats.specials++;
  if (m.type === 'ultimate') {
    f.stats.ultimates++;
    s.superFreeze = SUPER_FREEZE_FRAMES;
    s.superOwner = f.idx;
    emit(ctx, { t: 'ultimateStart', f: s.frame, fighter: f.idx, moveId: m.id });
  }
  void def;
  emit(ctx, { t: 'move', f: s.frame, fighter: f.idx, moveId: m.id, moveType: m.type, element: m.element });
}

function canUse(f: FighterState, m: MoveDef | undefined, air: boolean): m is MoveDef {
  if (!m) return false;
  if (air && !m.airOk && !m.airOnly) return false;
  if (!air && m.airOnly) return false;
  if ((m.energyCost ?? 0) > f.energy + 1e-6) return false;
  const slotIdx: number = m.slot === 'S1' ? 0 : m.slot === 'S2' ? 1 : m.slot === 'S3' ? 2 : -1;
  if (slotIdx >= 0 && f.cooldowns[slotIdx] > 0) return false;
  return true;
}

/** Interpreta o buffer e inicia um golpe. Retorna true se algo foi iniciado. */
function tryStartAttack(ctx: SimCtx, f: FighterState, input: number, air: boolean): boolean {
  const def = ctx.defs[f.idx];
  const mv = (slot: keyof typeof def.slots) => (def.slots[slot] ? def.moves[def.slots[slot]!] : undefined);

  if (buffered(f, BTN.ULT) && f.energy >= ENERGY_MAX - 1e-6) {
    const m = mv('ULT');
    if (canUse(f, m, air)) { consume(f, BTN.ULT); startMove(ctx, f, m); return true; }
  }
  // despertar: Especial 1 + Especial 2 juntos, com vida ≤ 50% (uma vez por round)
  if (!air && buffered(f, BTN.S1) && buffered(f, BTN.S2) && !f.awakenUsed && f.hp <= f.maxHp * 0.5) {
    const m = mv('AWK');
    if (canUse(f, m, air)) { consume(f, BTN.S1 | BTN.S2); startMove(ctx, f, m); return true; }
  }
  for (const [slot, btn] of SPECIAL_SLOTS) {
    if (!buffered(f, btn)) continue;
    const m = mv(slot);
    if (canUse(f, m, air)) { consume(f, btn); startMove(ctx, f, m); return true; }
  }
  if (buffered(f, BTN.LIGHT) && (hasBtn(input, BTN.BLOCK) || buffered(f, BTN.BLOCK))) {
    const m = mv(air ? 'AT' : 'THROW');
    if (m && canUse(f, m, air)) { consume(f, BTN.LIGHT | BTN.BLOCK); startMove(ctx, f, m); return true; }
  }
  const crouch = hasBtn(input, BTN.CROUCH);
  const fwd = hasBtn(input, f.facing === 1 ? BTN.RIGHT : BTN.LEFT);
  const back = hasBtn(input, f.facing === 1 ? BTN.LEFT : BTN.RIGHT);
  if (buffered(f, BTN.HEAVY)) {
    const m = mv(air ? 'AH' : crouch ? 'CH' : fwd ? 'FH' : back ? 'BH' : 'H');
    if (canUse(f, m, air)) { consume(f, BTN.HEAVY); startMove(ctx, f, m); return true; }
  }
  if (buffered(f, BTN.LIGHT)) {
    const m = mv(air ? 'AL' : crouch ? 'CL' : fwd ? 'FL' : 'L1');
    if (canUse(f, m, air)) { consume(f, BTN.LIGHT); startMove(ctx, f, m); return true; }
  }
  return false;
}

function tryCancel(ctx: SimCtx, f: FighterState, input: number, m: MoveDef): boolean {
  if (!m.cancel || f.moveFrame <= m.startup) return false;
  const def = ctx.defs[f.idx];
  const contact = f.moveHit || f.moveBlocked;
  const air = !f.grounded;
  const afterActive = f.moveFrame > m.startup + m.active;
  if (m.cancel.includes('chain') && m.chainNext && buffered(f, BTN.LIGHT) && (contact || afterActive)) {
    const next = def.moves[m.chainNext];
    if (next) { consume(f, BTN.LIGHT); startMove(ctx, f, next); return true; }
  }
  if (!contact) return false;
  if (m.cancel.includes('jump') && f.moveHit && f.grounded && buffered(f, BTN.JUMP)) {
    consume(f, BTN.JUMP);
    toNeutral(ctx, f);
    f.state = 'jump';
    f.stateFrame = 2;
    return true;
  }
  if (m.cancel.includes('ultimate') && buffered(f, BTN.ULT) && f.energy >= ENERGY_MAX - 1e-6) {
    const u = def.slots.ULT ? def.moves[def.slots.ULT] : undefined;
    if (canUse(f, u, air)) { consume(f, BTN.ULT); startMove(ctx, f, u); return true; }
  }
  if (m.cancel.includes('special')) {
    for (const [slot, btn] of SPECIAL_SLOTS) {
      if (!buffered(f, btn)) continue;
      const sm = def.slots[slot] ? def.moves[def.slots[slot]!] : undefined;
      if (canUse(f, sm, air)) { consume(f, btn); startMove(ctx, f, sm); return true; }
    }
  }
  if (m.cancel.includes('heavy') && buffered(f, BTN.HEAVY)) {
    const fwdH = hasBtn(input, f.facing === 1 ? BTN.RIGHT : BTN.LEFT);
    const backH = hasBtn(input, f.facing === 1 ? BTN.LEFT : BTN.RIGHT);
    const slot = air ? 'AH' : hasBtn(input, BTN.CROUCH) ? 'CH' : backH ? 'BH' : fwdH ? 'FH' : 'H';
    const hm = def.slots[slot] ? def.moves[def.slots[slot]!] : undefined;
    if (hm && hm.id !== m.id && canUse(f, hm, air)) { consume(f, BTN.HEAVY); startMove(ctx, f, hm); return true; }
  }
  return false;
}

export function endMove(ctx: SimCtx, f: FighterState, m: MoveDef | null): void {
  if (!f.grounded) {
    f.state = 'jump';
    f.stateFrame = 30;
    f.helpless = m?.type === 'special' || m?.type === 'ultimate';
    f.moveId = null;
    f.moveFrame = 0;
    return;
  }
  toNeutral(ctx, f);
}

// ------------------------------------------------------------------ atualização por frame

export function tickTimers(f: FighterState, ctx: SimCtx): void {
  const def = ctx.defs[f.idx];
  if (f.invuln > 0) f.invuln--;
  if (f.dodgeCooldown > 0) f.dodgeCooldown--;
  for (let i = 0; i < 3; i++) if (f.cooldowns[i] > 0) f.cooldowns[i]--;
  if (f.shieldTime > 0 && --f.shieldTime === 0) f.shieldHp = 0;
  if (f.hasteTime > 0) f.hasteTime--;
  if (f.powerTime > 0) f.powerTime--;
  if (f.counterHitFlash > 0) f.counterHitFlash--;
  if (f.awakened > 0) f.awakened--;
  if (f.slowTime > 0) f.slowTime--;
  if (f.state !== 'block' && f.state !== 'stunned') f.guard = Math.min(def.stats.guardMax, f.guard + GUARD_REGEN);
  if (ctx.s.phase === 'fight') f.energy = Math.min(ENERGY_MAX, f.energy + def.stats.passiveEnergy);
}

export function updateFighter(ctx: SimCtx, f: FighterState, input: number, pressed: number): void {
  const s = ctx.s;
  const o = s.fighters[1 - f.idx];
  const def = ctx.defs[f.idx];
  f.stateFrame++;
  if (pressed & BTN.BLOCK) f.lastBlockPress = s.frame;
  if (pressed & (BTN.DODGE | BTN.BLOCK)) f.lastTechPress = s.frame;
  const fwdBtn = f.facing === 1 ? BTN.RIGHT : BTN.LEFT;
  const backBtn = f.facing === 1 ? BTN.LEFT : BTN.RIGHT;
  const free = f.grounded && (f.state === 'idle' || f.state === 'walk') && f.landLag <= 0;
  if (pressed & fwdBtn) {
    // toque duplo para frente: dash que vira corrida se o botão continuar pressionado
    if (s.frame - f.lastForwardTap <= DOUBLE_TAP_WINDOW && free) {
      f.state = 'run';
      f.stateFrame = 0;
      f.vx = f.facing * def.stats.run * 1.9;
      emit(ctx, { t: 'dash', f: s.frame, fighter: f.idx, dir: 1 });
    }
    f.lastForwardTap = s.frame;
  }
  if (pressed & backBtn) {
    // toque duplo para trás: backdash com invulnerabilidade curta
    if (s.frame - f.lastBackTap <= DOUBLE_TAP_WINDOW && free && f.dodgeCooldown <= 0) {
      f.lastBackTap = -100;
      startDodge(ctx, f, 0, true);
      return;
    }
    f.lastBackTap = s.frame;
  }

  switch (f.state) {
    case 'intro':
    case 'victory':
    case 'defeat':
      f.vx = 0; f.vz = 0;
      return;
    case 'hitstun':
      if (--f.stun <= 0) toNeutral(ctx, f);
      return;
    case 'stunned':
      f.vx *= 0.8;
      if (--f.stun <= 0) toNeutral(ctx, f);
      return;
    case 'knockback':
      return;
    case 'knockdown':
      if (f.ko) return;
      if (--f.stun <= 0) { f.state = 'getup'; f.stateFrame = 0; f.stun = 22; f.invuln = 26; }
      return;
    case 'getup':
      if (--f.stun <= 0) toNeutral(ctx, f);
      return;
    case 'thrown':
      updateThrown(ctx, f, pressed, input);
      return;
    case 'dodge':
      updateDodge(ctx, f);
      return;
    case 'throw':
      updateThrow(ctx, f, o);
      return;
    case 'attack':
    case 'special':
    case 'ultimate':
      updateMove(ctx, f, input);
      return;
    case 'block':
      if (f.stun > 0) {
        // usa o buffer: o aperto costuma cair durante o hitstop do bloqueio
        if (buffered(f, BTN.DODGE) && f.grounded) {
          const gc = def.slots.GC ? def.moves[def.slots.GC] : undefined;
          if (gc && f.energy >= (gc.energyCost ?? 0)) {
            consume(f, BTN.DODGE);
            f.stun = 0;
            startMove(ctx, f, gc);
            f.facing = o.x >= f.x ? 1 : -1;
            emit(ctx, { t: 'guardCancel', f: s.frame, fighter: f.idx });
            return;
          }
        }
        f.stun--; f.vx *= 0.85; f.crouching = hasBtn(input, BTN.CROUCH);
        return;
      }
      break;
    default:
      break;
  }

  // ---------------- estados livres (idle, walk, run, crouch, jump, block sem stun)
  if (!f.grounded) {
    if (f.state !== 'jump') { f.state = 'jump'; f.stateFrame = 30; }
    f.airGuard = !f.helpless && hasBtn(input, BTN.BLOCK) && !(pressed & BTN.LIGHT);
    if (f.helpless) return;
    if (tryStartAttack(ctx, f, input, true)) return;
    const dirX = hasBtn(input, fwdBtn) ? 1 : hasBtn(input, backBtn) ? -1 : 0;
    if ((pressed & BTN.JUMP) && f.airJumpsUsed < def.stats.airJumps) {
      f.airJumpsUsed++;
      f.vy = def.stats.jumpV * 0.92;
      f.vx = f.facing * dirX * def.stats.jumpVX;
      emit(ctx, { t: 'airJump', f: s.frame, fighter: f.idx });
    } else if ((pressed & BTN.DODGE) && f.airDashUsed < def.stats.airDashes) {
      f.airDashUsed++;
      const d = dirX === -1 ? -1 : 1;
      f.vx = f.facing * d * 0.19;
      f.vy = Math.max(f.vy, 0.025);
      emit(ctx, { t: 'dash', f: s.frame, fighter: f.idx, dir: d * 2 });
    }
    return;
  }
  f.airGuard = false;

  if (f.state === 'jump') {
    // agachamento antes do pulo (3 frames)
    if (f.stateFrame >= 3) {
      const back = f.facing === 1 ? BTN.LEFT : BTN.RIGHT;
      const dir = hasBtn(input, fwdBtn) ? 1 : hasBtn(input, back) ? -1 : 0;
      f.vy = def.stats.jumpV;
      f.vx = f.facing * dir * def.stats.jumpVX * (f.hasteTime > 0 ? 1.2 : 1);
      f.vz = hasBtn(input, BTN.UP) ? -0.02 : hasBtn(input, BTN.DOWN) ? 0.02 : 0;
      f.grounded = false;
      f.y = 0.001;
      emit(ctx, { t: 'jump', f: s.frame, fighter: f.idx });
    } else if (tryStartAttack(ctx, f, input, false)) {
      // ataque durante o pré-pulo cancela o pulo
    }
    return;
  }

  if (f.landLag > 0) {
    f.landLag--;
    f.vx *= 0.5;
    f.vz = 0;
    if (f.state !== 'idle' && f.state !== 'crouch') { f.state = 'idle'; f.stateFrame = 0; }
    return;
  }

  if (tryStartAttack(ctx, f, input, false)) return;

  if ((pressed & BTN.DODGE) && f.dodgeCooldown <= 0) {
    const dir = hasBtn(input, BTN.UP) ? -1 : hasBtn(input, BTN.DOWN) ? 1 : hasBtn(input, fwdBtn) ? 2 : 0;
    startDodge(ctx, f, dir, false);
    return;
  }

  if (pressed & BTN.JUMP) {
    f.state = 'jump';
    f.stateFrame = 0;
    f.crouching = false;
    f.vx *= 0.4;
    return;
  }

  f.crouching = hasBtn(input, BTN.CROUCH);
  if (hasBtn(input, BTN.BLOCK)) {
    if (f.state !== 'block') { f.state = 'block'; f.stateFrame = 0; }
    f.vx = 0; f.vz = 0;
    return;
  }
  if (f.crouching) {
    if (f.state !== 'crouch') { f.state = 'crouch'; f.stateFrame = 0; }
    f.vx = 0; f.vz = 0;
    return;
  }

  const back = f.facing === 1 ? BTN.LEFT : BTN.RIGHT;
  const dx = hasBtn(input, fwdBtn) ? 1 : hasBtn(input, back) ? -1 : 0;
  const dz = hasBtn(input, BTN.UP) ? -1 : hasBtn(input, BTN.DOWN) ? 1 : 0;
  const haste = f.hasteTime > 0 ? 1.3 : 1;
  const running = f.state === 'run' && dx === 1;
  const speed = (running ? def.stats.run : dx === -1 ? def.stats.walk * 0.82 : def.stats.walk) * haste;
  f.vx = f.facing * dx * speed;
  f.vz = dz * def.stats.walk * 0.72 * haste;
  const next = running ? 'run' : dx || dz ? 'walk' : 'idle';
  if (f.state !== next) { f.state = next; f.stateFrame = 0; }
}

/** dir: -1/1 esquiva lateral (profundidade), 0 recuo/backdash, 2 rolamento para frente */
function startDodge(ctx: SimCtx, f: FighterState, dirIn: number, backdash: boolean): void {
  const def = ctx.defs[f.idx];
  let dir = dirIn;
  if ((dir === 1 || dir === -1) && Math.abs(f.z + dir * 0.9) > DEPTH_LIMIT) dir = -dir;
  f.state = 'dodge';
  f.stateFrame = 0;
  f.dodgeDir = dir;
  f.invuln = dir === 2 ? def.stats.dodgeInvuln + 2 : def.stats.dodgeInvuln + (dir === 0 ? (backdash ? -4 : -2) : 0);
  f.crouching = false;
  emit(ctx, { t: backdash ? 'dash' : 'dodge', f: ctx.s.frame, fighter: f.idx, dir: backdash ? -1 : dir } as never);
}

function updateDodge(ctx: SimCtx, f: FighterState): void {
  const side = f.dodgeDir === 1 || f.dodgeDir === -1;
  const roll = f.dodgeDir === 2;
  const len = side ? 18 : roll ? 22 : 17;
  if (side) {
    f.vz = f.stateFrame <= 12 ? f.dodgeDir * 0.075 : 0;
    f.vx = 0;
  } else if (roll) {
    f.vx = f.stateFrame <= 16 ? f.facing * 0.1 : f.vx * 0.5;
    f.vz = 0;
  } else {
    f.vx = f.stateFrame <= 10 ? -f.facing * 0.115 : f.vx * 0.6;
    f.vz = 0;
  }
  if (f.stateFrame >= len) {
    f.vx = 0; f.vz = 0;
    f.dodgeCooldown = 24;
    toNeutral(ctx, f);
  }
}

function updateMove(ctx: SimCtx, f: FighterState, input: number): void {
  const s = ctx.s;
  const def = ctx.defs[f.idx];
  const o = s.fighters[1 - f.idx];
  const m = currentMove(f, def);
  if (!m) { toNeutral(ctx, f); return; }
  f.moveFrame++;

  // golpe carregado: segurar o botão pesado congela a preparação; ao soltar, vira o golpe CHG
  if (m.chargeable && f.moveFrame === Math.max(1, m.startup - 2)) {
    if (hasBtn(input, BTN.HEAVY) && f.chargeFrames < 50) {
      f.chargeFrames++;
      f.moveFrame--;
      f.vx *= 0.7;
      if (f.chargeFrames === 16) emit(ctx, { t: 'charge', f: s.frame, fighter: f.idx, level: 1 });
      if (f.chargeFrames === 40) emit(ctx, { t: 'charge', f: s.frame, fighter: f.idx, level: 2 });
      return;
    }
    if (f.chargeFrames >= 16 && def.slots.CHG) {
      const chg = def.moves[def.slots.CHG];
      f.moveId = chg.id;
      f.moveFrame = Math.max(1, chg.startup - 2);
      f.chargeFrames = 0;
      emit(ctx, { t: 'move', f: s.frame, fighter: f.idx, moveId: chg.id, moveType: chg.type, element: chg.element });
      return;
    }
    f.chargeFrames = 0;
  }

  if (m.motion) {
    for (const k of m.motion) {
      const on = f.moveFrame === k.frame || (k.until !== undefined && f.moveFrame > k.frame && f.moveFrame <= k.until);
      if (!on) continue;
      if (k.vx !== undefined) f.vx = f.facing * k.vx * (f.hasteTime > 0 ? 1.15 : 1);
      if (k.vz !== undefined) f.vz = k.vz;
      if (k.vy !== undefined && f.moveFrame === k.frame) { f.vy = k.vy; if (f.grounded && k.vy > 0) { f.grounded = false; f.y = 0.001; } }
    }
  } else if (f.grounded) {
    f.vx *= 0.75;
  }
  if (f.grounded && !m.motion) f.vz = 0;

  if (m.teleport && f.moveFrame === m.teleport.frame) {
    const from = f.x;
    const side = o.x >= f.x ? 1 : -1;
    let nx = o.x + (m.teleport.behind ? side : -side) * m.teleport.distance;
    if (Math.abs(nx) > STAGE_HALF_WIDTH - 0.2) nx = o.x - side * m.teleport.distance;
    f.x = Math.max(-STAGE_HALF_WIDTH, Math.min(STAGE_HALF_WIDTH, nx));
    f.z = o.z;
    f.y = 0;
    f.vy = 0;
    f.grounded = true;
    f.facing = o.x >= f.x ? 1 : -1;
    f.vx = 0;
    emit(ctx, { t: 'teleport', f: s.frame, fighter: f.idx, fromX: from, toX: f.x });
  }

  if (m.projectile && f.moveFrame === m.projectile.frame) spawnProjectiles(ctx, f, m);

  if (m.buff && f.moveFrame === m.buff.frame) {
    if (m.buff.kind === 'shield') { f.shieldHp = m.buff.amount; f.shieldTime = m.buff.duration; }
    if (m.buff.kind === 'haste') f.hasteTime = m.buff.duration;
    if (m.buff.kind === 'power') f.powerTime = m.buff.duration;
    if (m.slot === 'AWK') {
      f.awakened = m.buff.duration;
      f.hasteTime = m.buff.duration;
      emit(ctx, { t: 'awaken', f: s.frame, fighter: f.idx });
    } else emit(ctx, { t: 'buff', f: s.frame, fighter: f.idx, kind: m.buff.kind });
  }

  if (tryCancel(ctx, f, input, m)) return;

  const total = m.startup + m.active + m.recovery;
  if (f.moveFrame >= total) {
    if (!f.moveHit && !f.moveBlocked && m.hitboxes.length) emit(ctx, { t: 'whiff', f: s.frame, fighter: f.idx, moveId: m.id });
    endMove(ctx, f, m);
  }
}

function updateThrow(ctx: SimCtx, f: FighterState, o: FighterState): void {
  const def = ctx.defs[f.idx];
  const m = currentMove(f, def);
  if (!m) { toNeutral(ctx, f); return; }
  f.moveFrame++;
  f.vx *= 0.6;
  if (f.moveHit && o.state === 'thrown' && o.heldBy === f.idx) {
    // posiciona a vítima
    const t = o.stateFrame;
    const side = t > 16 ? f.throwDir : 1;
    o.x = f.x + f.facing * side * (0.6 - Math.min(0.25, t * 0.01));
    o.z = f.z;
    if (m.airOnly) { o.y = f.y; o.vy = f.vy; }
    else o.y = t > 18 ? Math.min(0.9, (t - 18) * 0.08) : 0;
    if (t >= (m.airOnly ? 14 : 32)) releaseThrow(ctx, f, o, m);
    return;
  }
  const total = m.startup + m.active + m.recovery;
  if (f.moveFrame >= total) toNeutral(ctx, f);
}

function releaseThrow(ctx: SimCtx, f: FighterState, o: FighterState, m: MoveDef): void {
  const s = ctx.s;
  const def = ctx.defs[f.idx];
  const odef = ctx.defs[o.idx];
  const dmg = Math.round(m.damage * def.stats.dmgMul * odef.stats.defMul * (f.powerTime > 0 ? 1.2 : 1));
  o.hp = Math.max(0, o.hp - dmg);
  o.heldBy = -1;
  o.state = 'knockback';
  o.stateFrame = 0;
  o.grounded = false;
  o.y = Math.max(o.y, 0.05);
  // arremesso para frente ou para trás; o aéreo crava o adversário no chão
  o.vy = m.airOnly ? -0.12 : 0.13;
  o.vx = f.facing * f.throwDir * (m.airOnly ? 0.05 : 0.11);
  o.knockdownPending = true;
  o.comboTaken++;
  f.stats.damageDealt += dmg;
  f.stats.hitsLanded++;
  f.comboDealt = o.comboTaken;
  f.stats.maxCombo = Math.max(f.stats.maxCombo, f.comboDealt);
  f.energy = Math.min(ENERGY_MAX, f.energy + 10 * def.stats.energyGain);
  o.energy = Math.min(ENERGY_MAX, o.energy + 6 * odef.stats.energyGain);
  if (o.hp <= 0) o.ko = true;
  s.hitstop = 10;
  emit(ctx, { t: 'hit', f: s.frame, attacker: f.idx, x: o.x, y: 0.9, z: o.z, damage: dmg, heavy: true, counter: false, element: m.element, combo: o.comboTaken, launch: true });
  f.moveFrame = m.startup + m.active + Math.max(0, m.recovery - 16);
  f.moveHit = false;
}

function updateThrown(ctx: SimCtx, f: FighterState, pressed: number, input: number): void {
  const s = ctx.s;
  if (s.cinematic && s.cinematic.target === f.idx) return;
  const holder = f.heldBy >= 0 ? s.fighters[f.heldBy] : null;
  if (!holder || holder.state !== 'throw') { f.heldBy = -1; toNeutral(ctx, f); return; }
  // agarrões especiais não podem ser escapados
  const hm = holder.moveId ? ctx.defs[holder.idx].moves[holder.moveId] : undefined;
  if (hm?.noTech) return;
  // escape do arremesso: Leve + Defesa dentro da janela
  const techPress = (pressed & BTN.LIGHT) && (hasBtn(input, BTN.BLOCK) || (pressed & BTN.BLOCK));
  if (f.stateFrame <= THROW_TECH_WINDOW && techPress) {
    f.heldBy = -1;
    const dir = f.x >= holder.x ? 1 : -1;
    toNeutral(ctx, f);
    toNeutral(ctx, holder);
    f.vx = dir * 0.12;
    holder.vx = -dir * 0.12;
    f.stun = 0;
    f.state = 'stunned'; f.stun = 10;
    holder.state = 'stunned'; holder.stun = 10;
    emit(ctx, { t: 'throwTech', f: s.frame, x: (f.x + holder.x) / 2, y: 1.1 });
  }
}

/** Física: gravidade, atrito, limites e pouso. */
export function physics(ctx: SimCtx, f: FighterState): void {
  const s = ctx.s;
  const def = ctx.defs[f.idx];
  if (f.state === 'thrown' && f.heldBy >= 0) return;
  if (!f.grounded) {
    f.vy += f.state === 'knockback' ? GRAVITY * 0.92 : GRAVITY;
  }
  f.x += f.vx;
  f.y += f.vy;
  f.z += f.vz;

  if (f.grounded) {
    const controlled = f.state === 'walk' || f.state === 'run' || f.state === 'attack' || f.state === 'special' || f.state === 'ultimate' || f.state === 'dodge';
    if (!controlled) f.vx *= 0.82;
    if (f.state === 'knockdown' || f.state === 'getup' || f.state === 'hitstun' || f.state === 'block') f.vz *= 0.7;
  }

  if (f.z > DEPTH_LIMIT) { f.z = DEPTH_LIMIT; f.vz = 0; }
  if (f.z < -DEPTH_LIMIT) { f.z = -DEPTH_LIMIT; f.vz = 0; }
  if (f.x > STAGE_HALF_WIDTH) { f.x = STAGE_HALF_WIDTH; if (f.vx > 0) f.vx = f.state === 'knockback' ? -f.vx * 0.3 : 0; }
  if (f.x < -STAGE_HALF_WIDTH) { f.x = -STAGE_HALF_WIDTH; if (f.vx < 0) f.vx = f.state === 'knockback' ? -f.vx * 0.3 : 0; }

  if (!f.grounded && f.y <= 0 && f.vy <= 0) {
    f.y = 0;
    f.vy = 0;
    f.grounded = true;
    const wasHelpless = f.helpless;
    f.helpless = false;
    f.airJumpsUsed = 0;
    f.airDashUsed = 0;
    f.airGuard = false;
    // rolamento de recuperação: apertar esquiva/defesa perto do impacto com o chão
    if (f.state === 'knockback' && !f.ko && f.juggle < 5 && s.frame - f.lastTechPress <= 10) {
      const o = s.fighters[1 - f.idx];
      f.state = 'getup';
      f.stateFrame = 0;
      f.stun = 14;
      f.invuln = 18;
      f.juggle = 0;
      f.knockdownPending = false;
      f.vx = (f.x >= o.x ? 1 : -1) * 0.09;
      emit(ctx, { t: 'tech', f: s.frame, fighter: f.idx });
      return;
    }
    if (f.state === 'knockback') {
      f.state = 'knockdown';
      f.stateFrame = 0;
      f.stun = 34;
      f.vx *= 0.35;
      f.juggle = 0;
      f.knockdownPending = false;
      emit(ctx, { t: 'land', f: s.frame, fighter: f.idx, hard: true });
      return;
    }
    emit(ctx, { t: 'land', f: s.frame, fighter: f.idx, hard: false });
    const m = currentMove(f, def);
    if (m && (f.state === 'attack' || f.state === 'special' || f.state === 'ultimate')) {
      // golpe aéreo tocando o chão
      if (m.airOnly || f.moveFrame > m.startup + m.active || m.landingLag !== undefined) {
        const lag = m.landingLag ?? 4;
        toNeutral(ctx, f);
        f.landLag = lag;
        f.vx = 0;
      }
      return;
    }
    if (f.state === 'jump') {
      f.state = 'idle';
      f.stateFrame = 0;
      f.landLag = wasHelpless ? 10 : 3;
      f.vx = 0;
      f.vz = 0;
    }
  }
}
