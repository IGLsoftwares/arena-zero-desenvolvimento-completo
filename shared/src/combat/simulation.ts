import {
  FIRST_INTRO_FRAMES, INTRO_FRAMES, KO_SLOWMO_FRAMES, MATCH_END_FRAMES, MAX_SEPARATION,
  PUSH_DEPTH, PUSH_WIDTH, ROUND_END_FRAMES, STAGE_HALF_WIDTH,
} from '../constants';
import type { FighterDef, FighterState, MatchConfig, SimEvent, SimState } from '../types';
import { emit, type SimCtx } from './context';
import { bufferInput, physics, tickTimers, toNeutral, updateFighter } from './fighter';
import { updateProjectiles } from './projectiles';
import { resolveMelee, resolveThrows, updateCinematic } from './resolve';
import { cloneState, createSimState, resetForRound } from './state';

/**
 * Simulação de luta determinística em passo fixo (60 Hz).
 * A mesma classe roda no cliente (Arcade/predição online) e no servidor autoritativo.
 */
export class Simulation {
  state: SimState;
  readonly defs: [FighterDef, FighterDef];

  constructor(defs: [FighterDef, FighterDef], config: Partial<MatchConfig> = {}, seed = 1) {
    this.defs = defs;
    this.state = createSimState(config, defs, seed);
  }

  snapshot(): SimState {
    return cloneState(this.state);
  }

  restore(s: SimState): void {
    this.state = cloneState(s);
  }

  /** Avança um frame com as entradas dos dois jogadores. Retorna os eventos gerados. */
  step(inputs: [number, number]): SimEvent[] {
    const ctx: SimCtx = { s: this.state, defs: this.defs, events: [], inputs };
    stepState(ctx);
    return ctx.events;
  }
}

export function stepState(ctx: SimCtx): void {
  const s = ctx.s;
  if (s.over) return;
  s.frame++;
  switch (s.phase) {
    case 'intro': stepIntro(ctx); break;
    case 'fight': stepFight(ctx); break;
    case 'roundEnd': stepRoundEnd(ctx); break;
    case 'matchEnd': stepMatchEnd(ctx); break;
  }
}

function stepIntro(ctx: SimCtx): void {
  const s = ctx.s;
  if (s.phaseFrame === 0) emit(ctx, { t: 'roundStart', f: s.frame, round: s.round });
  s.phaseFrame++;
  for (const f of s.fighters) {
    f.prevInput = ctx.inputs[f.idx];
    f.state = 'intro';
    f.stateFrame++;
  }
  const len = s.round === 1 ? FIRST_INTRO_FRAMES : INTRO_FRAMES;
  if (s.phaseFrame >= len) {
    s.phase = 'fight';
    s.phaseFrame = 0;
    for (const f of s.fighters) { f.state = 'idle'; f.stateFrame = 0; f.buffer = f.buffer.map(() => 0); }
    emit(ctx, { t: 'fight', f: s.frame, round: s.round });
  }
}

function stepFight(ctx: SimCtx): void {
  const s = ctx.s;
  s.phaseFrame++;
  const frozen = s.hitstop > 0 || s.superFreeze > 0 || s.cinematic !== null;
  const pressed: [number, number] = [
    bufferInput(s.fighters[0], ctx.inputs[0], frozen),
    bufferInput(s.fighters[1], ctx.inputs[1], frozen),
  ];
  if (s.hitstop > 0) { s.hitstop--; return; }
  if (s.superFreeze > 0) {
    s.superFreeze--;
    s.fighters[s.superOwner].stateFrame++;
    return;
  }
  if (s.cinematic) {
    updateCinematic(ctx);
    if (!s.cinematic) checkRoundEnd(ctx);
    return;
  }

  if (!s.config.infiniteTime && s.timer > 0) s.timer--;

  for (const f of s.fighters) tickTimers(f, ctx);
  // câmera lenta da esquiva perfeita: o lutador afetado só avança em frames alternados
  const slowed = (f: FighterState) => f.slowTime > 0 && s.frame % 2 === 1;
  if (!slowed(s.fighters[0])) updateFighter(ctx, s.fighters[0], ctx.inputs[0], pressed[0]);
  if (!slowed(s.fighters[1])) updateFighter(ctx, s.fighters[1], ctx.inputs[1], pressed[1]);
  for (const f of s.fighters) if (!slowed(f)) physics(ctx, f);
  separate(s.fighters[0], s.fighters[1]);
  updateFacing(s.fighters[0], s.fighters[1]);
  updateFacing(s.fighters[1], s.fighters[0]);
  updateProjectiles(ctx);
  resolveThrows(ctx);
  resolveMelee(ctx);
  checkRoundEnd(ctx);
}

const FACE_STATES = new Set(['idle', 'walk', 'crouch', 'block', 'getup']);

function updateFacing(f: FighterState, o: FighterState): void {
  if (!f.grounded || !FACE_STATES.has(f.state)) return;
  if (f.state === 'block' && f.stun > 0) return;
  const dx = o.x - f.x;
  if (Math.abs(dx) > 0.04) f.facing = dx > 0 ? 1 : -1;
}

/** Caixas de empurrão e separação máxima (limite da câmera). */
function separate(a: FighterState, b: FighterState): void {
  const solid = (f: FighterState) => f.state !== 'knockdown' && f.state !== 'thrown' && f.heldBy < 0 && !(f.state === 'dodge' && f.dodgeDir === 2);
  if (solid(a) && solid(b) && Math.abs(a.z - b.z) < PUSH_DEPTH && Math.abs(a.y - b.y) < 1.1) {
    const dx = b.x - a.x;
    const ov = PUSH_WIDTH - Math.abs(dx);
    if (ov > 0) {
      const dir = dx !== 0 ? Math.sign(dx) : a.facing;
      let pa = ov / 2;
      let pb = ov / 2;
      if (Math.abs(a.x - dir * pa) > STAGE_HALF_WIDTH) { pb += pa; pa = 0; }
      if (Math.abs(b.x + dir * pb) > STAGE_HALF_WIDTH) { pa += pb; pb = 0; }
      a.x -= dir * pa;
      b.x += dir * pb;
    }
  }
  const sep = b.x - a.x;
  if (Math.abs(sep) > MAX_SEPARATION) {
    const ex = (Math.abs(sep) - MAX_SEPARATION) / 2;
    const dir = Math.sign(sep);
    a.x += dir * ex;
    b.x -= dir * ex;
  }
  a.x = Math.max(-STAGE_HALF_WIDTH, Math.min(STAGE_HALF_WIDTH, a.x));
  b.x = Math.max(-STAGE_HALF_WIDTH, Math.min(STAGE_HALF_WIDTH, b.x));
}

function checkRoundEnd(ctx: SimCtx): void {
  const s = ctx.s;
  if (s.phase !== 'fight' || s.cinematic) return;
  const [a, b] = s.fighters;
  const koA = a.hp <= 0;
  const koB = b.hp <= 0;
  let winner = -1;
  let reason: SimState['roundWinReason'] = null;
  if (koA || koB) {
    winner = koA && koB ? 2 : koA ? 1 : 0;
    reason = winner === 2 ? 'draw' : (s.fighters[winner].hp >= s.fighters[winner].maxHp ? 'perfect' : 'ko');
    if (winner !== 2) emit(ctx, { t: 'ko', f: s.frame, loser: 1 - winner, winner, perfect: reason === 'perfect' });
    else emit(ctx, { t: 'ko', f: s.frame, loser: 0, winner: 2, perfect: false });
  } else if (!s.config.infiniteTime && s.timer <= 0) {
    const ra = a.hp / a.maxHp;
    const rb = b.hp / b.maxHp;
    winner = Math.abs(ra - rb) < 1e-9 ? 2 : ra > rb ? 0 : 1;
    reason = winner === 2 ? 'draw' : 'time';
    emit(ctx, { t: 'timeOver', f: s.frame });
  }
  if (winner < 0) return;
  s.phase = 'roundEnd';
  s.phaseFrame = 0;
  s.roundWinners.push(winner);
  s.roundWinReason = reason;
  if (winner === 2) { a.wins++; b.wins++; } else s.fighters[winner].wins++;
  emit(ctx, { t: 'roundEnd', f: s.frame, winner, reason: reason ?? 'ko' });
}

function stepRoundEnd(ctx: SimCtx): void {
  const s = ctx.s;
  s.phaseFrame++;
  for (const f of s.fighters) { f.prevInput = 0; }
  // câmera lenta do nocaute: a física avança em frames alternados
  const slow = s.roundWinReason !== 'time' && s.phaseFrame < KO_SLOWMO_FRAMES && s.phaseFrame % 2 === 1;
  if (!slow) {
    if (s.hitstop > 0) s.hitstop--;
    else {
      for (const f of s.fighters) {
        if (f.state === 'attack' || f.state === 'special' || f.state === 'ultimate' || f.state === 'dodge' || f.state === 'hitstun' || f.state === 'stunned' || f.state === 'block' || f.state === 'thrown') {
          if (f.state === 'thrown') f.heldBy = -1;
          if (f.ko) { f.state = 'knockback'; f.grounded = false; f.y = Math.max(f.y, 0.02); }
          else toNeutral(ctx, f);
        }
        if (f.state === 'getup') toNeutral(ctx, f);
        updateFighter(ctx, f, 0, 0);
        physics(ctx, f);
      }
      updateProjectiles(ctx);
    }
  }
  const w = s.roundWinners[s.roundWinners.length - 1];
  if (s.phaseFrame === 80 && w !== 2) {
    const wf = s.fighters[w];
    if (!wf.ko && wf.grounded) { wf.state = 'victory'; wf.stateFrame = 0; wf.vx = 0; }
  }
  if (s.phaseFrame >= ROUND_END_FRAMES) {
    const [a, b] = s.fighters;
    const need = s.config.roundsToWin;
    const tooMany = s.round >= need * 2 + 1;
    if (a.wins >= need || b.wins >= need || tooMany) {
      s.phase = 'matchEnd';
      s.phaseFrame = 0;
      s.winner = a.wins === b.wins ? 2 : a.wins > b.wins ? 0 : 1;
      for (const f of s.fighters) {
        f.state = s.winner === 2 ? 'defeat' : f.idx === s.winner ? 'victory' : 'defeat';
        f.stateFrame = 0;
        f.vx = f.vy = f.vz = 0;
        f.y = 0;
        f.grounded = true;
      }
      emit(ctx, { t: 'matchEnd', f: s.frame, winner: s.winner });
    } else {
      s.round++;
      s.phase = 'intro';
      s.phaseFrame = 0;
      s.roundWinReason = null;
      resetForRound(s, ctx.defs);
    }
  }
}

function stepMatchEnd(ctx: SimCtx): void {
  const s = ctx.s;
  s.phaseFrame++;
  for (const f of s.fighters) f.stateFrame++;
  if (s.phaseFrame >= MATCH_END_FRAMES) s.over = true;
}
