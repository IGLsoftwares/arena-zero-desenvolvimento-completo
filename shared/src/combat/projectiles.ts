import { STAGE_HALF_WIDTH } from '../constants';
import type { FighterState, MoveDef, ProjectileDef, ProjectileState, WorldBox } from '../types';
import { hurtboxes, isInvulnerable, overlap } from './boxes';
import { emit, type SimCtx } from './context';
import { applyHit, checkPerfectDodge, type HitData } from './resolve';
import { rand } from './state';

export function projectileDef(ctx: SimCtx, p: ProjectileState): ProjectileDef | undefined {
  const m = ctx.defs[p.owner].moves[p.moveId];
  const d = m?.projectile;
  return p.kind === 'c' ? d?.child : d;
}

function makeProjectile(ctx: SimCtx, owner: FighterState, m: MoveDef, kind: 'p' | 'c', d: ProjectileDef,
  x: number, y: number, z: number, vx: number, vy: number, facing: 1 | -1): ProjectileState {
  const s = ctx.s;
  const p: ProjectileState = {
    id: s.nextProjectileId++, owner: owner.idx, moveId: m.id, kind, behavior: d.behavior,
    x, y, z, vx, vy, vz: 0, facing, age: 0, life: d.life,
    hitsLeft: d.hits ?? 1, hitCooldown: 0, element: m.element, dead: false,
  };
  s.projectiles.push(p);
  emit(ctx, { t: 'projectile', f: s.frame, owner: owner.idx, id: p.id, element: m.element, behavior: d.behavior });
  return p;
}

export function spawnProjectiles(ctx: SimCtx, f: FighterState, m: MoveDef): void {
  const s = ctx.s;
  const d = m.projectile!;
  const o = s.fighters[1 - f.idx];
  const count = d.count ?? 1;
  switch (d.behavior) {
    case 'pillar': {
      const x = Math.max(-STAGE_HALF_WIDTH, Math.min(STAGE_HALF_WIDTH, o.x));
      makeProjectile(ctx, f, m, 'p', d, x, d.h / 2, o.z, 0, 0, f.facing);
      break;
    }
    case 'turret':
    case 'orbit': {
      for (const p of s.projectiles) if (p.owner === f.idx && p.behavior === d.behavior) p.dead = true;
      const x = d.behavior === 'turret' ? f.x - f.facing * 0.7 : f.x;
      makeProjectile(ctx, f, m, 'p', d, x, f.y + d.oy, f.z, 0, 0, f.facing);
      break;
    }
    case 'beam':
      makeProjectile(ctx, f, m, 'p', d, f.x + f.facing * d.ox, f.y + d.oy, f.z, 0, 0, f.facing);
      break;
    case 'rain':
      for (let k = 0; k < count; k++) {
        const jitter = (rand(s) - 0.5) * 0.5;
        const x = Math.max(-STAGE_HALF_WIDTH, Math.min(STAGE_HALF_WIDTH, o.x + (k - (count - 1) / 2) * 0.75 + jitter));
        const z = Math.max(-1.4, Math.min(1.4, o.z + (rand(s) - 0.5) * 0.8));
        makeProjectile(ctx, f, m, 'p', d, x, d.oy + k * 0.85, z, 0, -0.14, f.facing);
      }
      break;
    default:
      for (let k = 0; k < count; k++) {
        const oz = count > 1 ? (k - (count - 1) / 2) * (d.spreadZ ?? 0.6) : 0;
        const y = d.behavior === 'ground' ? d.oy : f.y + d.oy;
        let vx = f.facing * d.speed;
        if (d.behavior === 'arc') {
          // mira a posição visível do alvo no disparo (sqrt é exato no IEEE 754: determinístico)
          const g = -(d.gravity ?? -0.008);
          const vy0 = d.vy ?? 0;
          const h0 = y - 0.25;
          const t = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g;
          const want = (o.x - (f.x + f.facing * d.ox)) / t;
          vx = f.facing * Math.max(0.035, Math.min(d.speed * 1.5, want * f.facing));
        }
        const p = makeProjectile(ctx, f, m, 'p', d, f.x + f.facing * d.ox, y, f.z + (d.oz ?? 0), vx, d.vy ?? 0, f.facing);
        p.vz = count > 1 ? oz * 0.03 : 0;
        p.z += oz * 0.2;
      }
  }
}

export function projectileBox(p: ProjectileState, d: ProjectileDef): WorldBox {
  return { x0: p.x - d.w / 2, x1: p.x + d.w / 2, y0: p.y - d.h / 2, y1: p.y + d.h / 2, z0: p.z - d.d / 2, z1: p.z + d.d / 2 };
}

function isActive(p: ProjectileState, d: ProjectileDef): boolean {
  if (p.dead || p.hitsLeft <= 0 || p.hitCooldown > 0) return false;
  if (p.behavior === 'turret') return false;
  if (p.behavior === 'pillar') return p.age > (d.delay ?? 0) && p.age <= (d.delay ?? 0) + 14;
  return true;
}

function kill(ctx: SimCtx, p: ProjectileState): void {
  if (p.dead) return;
  p.dead = true;
  emit(ctx, { t: 'projectileEnd', f: ctx.s.frame, id: p.id, x: p.x, y: p.y, z: p.z, element: p.element });
}

function hitData(d: ProjectileDef, m: MoveDef): HitData {
  return {
    damage: d.damage, chip: d.chip ?? 0, hitstun: d.hitstun, blockstun: d.blockstun, hitstop: d.hitstop ?? 6,
    knockback: d.knockback, launch: d.launch, knockdown: d.knockdown, level: d.level ?? 'mid', element: m.element,
    moveType: m.type, heavy: d.damage >= 70, juggle: 1,
  };
}

export function updateProjectiles(ctx: SimCtx): void {
  const s = ctx.s;
  for (const p of s.projectiles) {
    if (p.dead) continue;
    const d = projectileDef(ctx, p);
    const m = ctx.defs[p.owner].moves[p.moveId];
    if (!d || !m) { p.dead = true; continue; }
    const owner = s.fighters[p.owner];
    p.age++;
    if (p.hitCooldown > 0) p.hitCooldown--;
    switch (p.behavior) {
      case 'linear':
      case 'ground':
        p.x += p.vx; p.y += p.vy; p.z += p.vz;
        break;
      case 'arc':
        p.vy += d.gravity ?? -0.008;
        p.x += p.vx; p.y += p.vy;
        if (p.y <= 0.25) { kill(ctx, p); continue; }
        break;
      case 'rain':
        p.y += p.vy;
        if (p.y <= 0.3) { kill(ctx, p); continue; }
        break;
      case 'turret': {
        const tx = owner.x - owner.facing * 0.75;
        // sem trigonometria na simulação: a oscilação da invocação é apenas visual no cliente
        const ty = owner.y + d.oy;
        p.x += (tx - p.x) * 0.08;
        p.y += (ty - p.y) * 0.08;
        p.z += (owner.z - p.z) * 0.08;
        const target = s.fighters[1 - p.owner];
        p.facing = target.x >= p.x ? 1 : -1;
        if (d.child && p.age > 24 && p.age % (d.fireInterval ?? 60) === 0) {
          const c = makeProjectile(ctx, owner, m, 'c', d.child, p.x + p.facing * 0.3, p.y - 0.4, p.z, p.facing * d.child.speed, -0.012, p.facing);
          c.vz = (target.z - p.z) * 0.01;
        }
        break;
      }
      case 'beam':
        p.x = owner.x + owner.facing * d.ox;
        p.y = owner.y + d.oy;
        p.z = owner.z;
        p.facing = owner.facing;
        if (owner.state === 'hitstun' || owner.state === 'knockback' || owner.state === 'stunned') { kill(ctx, p); continue; }
        break;
      case 'orbit':
        p.x = owner.x; p.y = owner.y + d.oy; p.z = owner.z;
        break;
      case 'pillar':
        break;
    }
    if (p.age > p.life || Math.abs(p.x) > STAGE_HALF_WIDTH + 2.5) { kill(ctx, p); continue; }

    // acerto no adversário
    if (!isActive(p, d)) continue;
    const target = s.fighters[1 - p.owner];
    const tdef = ctx.defs[target.idx];
    if (isInvulnerable(target, tdef)) {
      if (target.state === 'dodge' && target.stateFrame <= 8 && hurtboxes(target, tdef).some((h) => overlap(projectileBox(p, d), h))) {
        checkPerfectDodge(ctx, owner, target, null, 100000 + p.id);
      }
      continue;
    }
    const box = projectileBox(p, d);
    const hb = hurtboxes(target, tdef);
    if (!hb.some((h) => overlap(box, h))) continue;
    const res = applyHit(ctx, owner, target, hitData(d, m), 'projectile', { x: p.x - p.facing * d.w * 0.3, y: p.y, z: p.z });
    if (res === 'none') continue;
    if (res === 'parry') { kill(ctx, p); continue; }
    p.hitsLeft--;
    p.hitCooldown = d.hitInterval ?? 999;
    if (p.hitsLeft <= 0 && p.behavior !== 'beam') kill(ctx, p);
  }

  // choque entre projéteis
  const list = s.projectiles;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.dead || a.behavior === 'turret' || a.behavior === 'pillar') continue;
    const da = projectileDef(ctx, a);
    if (!da) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.dead || b.owner === a.owner || b.behavior === 'turret' || b.behavior === 'pillar') continue;
      const db = projectileDef(ctx, b);
      if (!db || !overlap(projectileBox(a, da), projectileBox(b, db))) continue;
      emit(ctx, { t: 'clash', f: s.frame, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
      const aStrong = a.behavior === 'beam' || (a.behavior === 'orbit' && da.absorbs);
      const bStrong = b.behavior === 'beam' || (b.behavior === 'orbit' && db.absorbs);
      if (!aStrong) kill(ctx, a); else if (a.behavior === 'orbit' && --a.hitsLeft <= 0) kill(ctx, a);
      if (!bStrong) kill(ctx, b); else if (b.behavior === 'orbit' && --b.hitsLeft <= 0) kill(ctx, b);
      if (a.dead) break;
    }
  }
  s.projectiles = s.projectiles.filter((p) => !p.dead);
}
