import type { Box, FighterDef, FighterState, HitboxDef, MoveDef, WorldBox } from '../types';

/** Converte uma caixa local (relativa aos pés do lutador e à direção) em caixa de mundo. */
export function toWorld(px: number, py: number, pz: number, facing: number, b: Box, zOverride?: number): WorldBox {
  const cx = px + facing * b.x;
  const cy = py + b.y;
  const cz = zOverride ?? pz + (b.z ?? 0);
  return {
    x0: cx - b.w / 2, x1: cx + b.w / 2,
    y0: cy - b.h / 2, y1: cy + b.h / 2,
    z0: cz - b.d / 2, z1: cz + b.d / 2,
  };
}

export function overlap(a: WorldBox, b: WorldBox): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 && a.z1 > b.z0;
}

export function boxCenter(a: WorldBox, b: WorldBox): { x: number; y: number; z: number } {
  return {
    x: (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2,
    y: (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2,
    z: (Math.max(a.z0, b.z0) + Math.min(a.z1, b.z1)) / 2,
  };
}

const STAND: Box[] = [
  { x: 0, y: 0.45, w: 0.56, h: 0.9, d: 0.5 },
  { x: 0.02, y: 1.27, w: 0.62, h: 0.82, d: 0.55 },
];
const CROUCH: Box[] = [
  { x: 0, y: 0.35, w: 0.62, h: 0.7, d: 0.55 },
  { x: 0.06, y: 0.86, w: 0.66, h: 0.38, d: 0.6 },
];
const AIR: Box[] = [{ x: 0, y: 0.85, w: 0.6, h: 1.2, d: 0.55 }];
const TUMBLE: Box[] = [{ x: 0, y: 0.55, w: 0.95, h: 0.85, d: 0.6 }];

export function currentMove(f: FighterState, def: FighterDef): MoveDef | null {
  return f.moveId ? def.moves[f.moveId] ?? null : null;
}

export function isInvulnerable(f: FighterState, def: FighterDef): boolean {
  if (f.invuln > 0) return true;
  if (f.state === 'knockdown' || f.state === 'getup' || f.state === 'intro' || f.state === 'victory' || f.state === 'defeat') return true;
  if (f.state === 'thrown') return true;
  const m = currentMove(f, def);
  if (m?.invuln && f.moveFrame >= m.invuln[0] && f.moveFrame <= m.invuln[1]) return true;
  // durante a aparição do teleporte o lutador fica intangível
  if (m?.teleport && f.moveFrame <= m.teleport.frame + 1) return true;
  return false;
}

export function hurtboxes(f: FighterState, def: FighterDef): WorldBox[] {
  if (f.state === 'knockdown' || f.state === 'getup' || f.state === 'intro' || f.state === 'thrown') return [];
  let set = STAND;
  if (f.state === 'knockback') set = TUMBLE;
  else if (!f.grounded) set = AIR;
  else if (f.crouching) set = CROUCH;
  const s = def.hurtScale;
  const out = set.map((b) => toWorld(f.x, f.y, f.z, f.facing, { ...b, w: b.w * s, h: b.h * s, y: b.y * s }));
  // membros estendidos durante o ataque também podem ser atingidos (punição de golpes errados)
  const m = currentMove(f, def);
  if (m && m.hitboxes.length && f.moveFrame > m.startup && f.moveFrame <= m.startup + m.active + Math.floor(m.recovery / 2)) {
    const hb = m.hitboxes[0];
    if (hb.x < 2 && hb.w < 2) {
      out.push(toWorld(f.x, f.y, f.z, f.facing, { x: hb.x * 0.85, y: hb.y, w: hb.w * 0.7, h: hb.h * 0.8, d: hb.d * 0.8 }));
    }
  }
  return out;
}

export function activeHitboxes(f: FighterState, m: MoveDef, trackZ: number | null): { box: WorldBox; def: HitboxDef; group: number }[] {
  const out: { box: WorldBox; def: HitboxDef; group: number }[] = [];
  for (const hb of m.hitboxes) {
    if (f.moveFrame < hb.start || f.moveFrame > hb.end) continue;
    const g = hb.group ?? 0;
    if (f.hitGroups & (1 << g)) continue;
    const z = m.tracking && trackZ !== null ? Math.max(f.z - 1.2, Math.min(f.z + 1.2, trackZ)) : undefined;
    out.push({ box: toWorld(f.x, f.y, f.z, f.facing, hb, z), def: hb, group: g });
  }
  return out;
}
