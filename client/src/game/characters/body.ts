import * as THREE from 'three';
import type { AppearanceConfig } from '@arena-zero/shared';
import { SURF } from '../engine/materials';
import { limb, limbWeights, type SkinnedBuilder, type Weights } from './meshBuilder';
import type { BoneName, Rig } from './skeleton';

/**
 * Corpo anime procedural: tronco, membros, mãos, pés e cabeça modelados por perfis suaves,
 * com roupas "pintadas" por região (cor + tipo de superfície PBR) e peças extras
 * (cintos, saias, casacos, mangas, armaduras) — tudo skinned no mesmo esqueleto.
 */
export interface Palette { skin: THREE.Color; primary: THREE.Color; secondary: THREE.Color; accent: THREE.Color; dark: THREE.Color; glow: THREE.Color }

export function palette(a: AppearanceConfig): Palette {
  return {
    skin: new THREE.Color(a.skin),
    primary: new THREE.Color(a.primary),
    secondary: new THREE.Color(a.secondary),
    accent: new THREE.Color(a.accent),
    dark: new THREE.Color(a.primary).multiplyScalar(0.35),
    glow: new THREE.Color(a.accent).multiplyScalar(1.4),
  };
}

type Part = 'torso' | 'bust' | 'neck' | 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'foot' | 'deltoid';
type Paint = [THREE.Color, number];

/** Pintura das roupas por região do corpo (posição de bind no mundo, escala unitária). */
function painter(a: AppearanceConfig, c: Palette, hipsY: number): (part: Part, w: THREE.Vector3, l: THREE.Vector3) => Paint {
  const S = SURF;
  return (part, w, l) => {
    const h = w.y - hipsY;
    const front = w.z > 0;
    const ax = Math.abs(w.x);
    const ankle = part === 'shin' && -l.y > 0.3;
    switch (a.outfit) {
      case 'gi': {
        if (part === 'torso' || part === 'bust') {
          if (h > 0.06 && h < 0.12) return [c.accent, S.CLOTH];
          if (front && h > 0.26 && ax < (h - 0.24) * 0.55) return [c.skin, S.SKIN];
          return [c.primary, S.CLOTH];
        }
        if (part === 'neck') return [c.skin, S.SKIN];
        if (part === 'upperArm' || part === 'deltoid') return -l.y < 0.2 || part === 'deltoid' ? [c.primary, S.CLOTH] : [c.skin, S.SKIN];
        if (part === 'forearm') return -l.y > 0.17 ? [c.secondary, S.LEATHER] : [c.skin, S.SKIN];
        if (part === 'hand') return -l.y < 0.06 ? [c.secondary, S.LEATHER] : [c.skin, S.SKIN];
        if (part === 'foot') return [c.secondary, S.LEATHER];
        if (ankle) return [c.secondary, S.CLOTH];
        return [c.primary, S.CLOTH];
      }
      case 'casaco': {
        if (part === 'torso' || part === 'bust') {
          if (front && ax < 0.018 && h > 0.05) return [c.accent, S.EMISSIVE];
          if (front && h > 0.3 && ax < (h - 0.28) * 0.5) return [c.secondary, S.SILK];
          return [c.primary, S.CLOTH];
        }
        if (part === 'neck') return [c.skin, S.SKIN];
        if (part === 'hand') return [c.dark, S.LEATHER];
        if (part === 'upperArm' || part === 'forearm' || part === 'deltoid') return part === 'forearm' && -l.y > 0.2 ? [c.accent, S.LEATHER] : [c.primary, S.CLOTH];
        if (part === 'shin' && -l.y > 0.1) return [c.dark, S.LEATHER];
        if (part === 'foot') return [c.dark, S.LEATHER];
        return [c.secondary, S.CLOTH];
      }
      case 'armadura': {
        if (part === 'torso' || part === 'bust') {
          if (h > 0.34 && h < 0.355) return [c.accent, S.EMISSIVE];
          if (h > 0.2) return [c.secondary, S.METAL];
          if (h > 0.05 && h < 0.11) return [c.dark, S.LEATHER];
          return [c.primary, S.CLOTH];
        }
        if (part === 'neck') return [c.skin, S.SKIN];
        if (part === 'deltoid') return [c.secondary, S.METAL];
        if (part === 'upperArm') return [c.primary, S.CLOTH];
        if (part === 'forearm' || part === 'hand') return [c.secondary, S.METAL];
        if (part === 'thigh') return front && -l.y < 0.3 ? [c.secondary, S.METAL] : [c.primary, S.CLOTH];
        return [c.secondary, S.METAL];
      }
      case 'manto': {
        if (part === 'torso' || part === 'bust') {
          if (front && ax < (0.5 - h) * 0.12 && h > 0.1) return [c.secondary, S.SILK];
          if (h > 0.05 && h < 0.1) return [c.accent, S.EMISSIVE];
          return [c.primary, S.CLOTH];
        }
        if (part === 'neck') return [c.skin, S.SKIN];
        if (part === 'hand') return [c.skin, S.SKIN];
        if (part === 'forearm') return -l.y > 0.18 ? [c.accent, S.LEATHER] : [c.primary, S.CLOTH];
        if (part === 'upperArm' || part === 'deltoid') return [c.primary, S.CLOTH];
        if (part === 'foot') return [c.dark, S.LEATHER];
        return [c.secondary, S.CLOTH];
      }
      case 'traje': {
        if ((part === 'upperArm' || part === 'forearm' || part === 'thigh' || part === 'shin') && Math.abs(l.x) > 0.034 && Math.abs(l.z) < 0.012) return [c.accent, S.EMISSIVE];
        if (part === 'torso' && ax > 0.11 && ax < 0.118 && h > 0.05) return [c.accent, S.EMISSIVE];
        if (part === 'neck') return [c.primary, S.SILK];
        if (part === 'forearm' && -l.y > 0.08) return [c.secondary, S.LEATHER];
        if (part === 'hand') return [c.secondary, S.LEATHER];
        if (part === 'shin' && -l.y > 0.15) return [c.secondary, S.LEATHER];
        if (part === 'foot') return [c.secondary, S.LEATHER];
        return [c.primary, S.SILK];
      }
      case 'quimono': {
        if (part === 'torso' || part === 'bust') {
          if (h > 0.05 && h < 0.17) return [c.accent, S.SILK];
          const cross = front && h > 0.24 && (w.x + 0.02) > -(h - 0.26) * 0.6 && (w.x - 0.0) < (h - 0.26) * 0.25;
          if (cross) return [c.skin, S.SKIN];
          if (front && Math.abs(w.x + (h - 0.3) * 0.25) < 0.015) return [c.secondary, S.SILK];
          return [c.primary, S.SILK];
        }
        if (part === 'neck') return [c.skin, S.SKIN];
        if (part === 'hand') return [c.skin, S.SKIN];
        if (part === 'upperArm' || part === 'deltoid') return [c.primary, S.SILK];
        if (part === 'forearm') return [c.skin, S.SKIN];
        if (part === 'foot') return [c.secondary, S.CLOTH];
        return [c.secondary, S.CLOTH];
      }
      case 'jaqueta':
      default: {
        if (part === 'torso' || part === 'bust') {
          if (front && ax < 0.06 && h > 0.12) return [c.secondary, S.CLOTH];
          if (h < 0.05) return [c.dark, S.CLOTH];
          return [c.primary, S.LEATHER];
        }
        if (part === 'neck') return [c.skin, S.SKIN];
        if (part === 'upperArm' || part === 'deltoid') return [c.primary, S.LEATHER];
        if (part === 'forearm') return -l.y > 0.2 ? [c.accent, S.CLOTH] : [c.primary, S.LEATHER];
        if (part === 'hand') return [c.skin, S.SKIN];
        if (part === 'shin' && -l.y > 0.18) return [c.dark, S.LEATHER];
        if (part === 'foot') return [c.dark, S.LEATHER];
        return [c.dark, S.CLOTH];
      }
    }
  };
}

function torsoWeights(hipsY: number) {
  return (_l: THREE.Vector3, w: THREE.Vector3): Weights => {
    const h = w.y - hipsY;
    const sm = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
    if (h < 0.05) return [['hips', 1]];
    if (h < 0.16) { const t = sm(0.05, 0.16, h); return [['hips', 1 - t], ['spine', t]]; }
    if (h < 0.3) { const t = sm(0.16, 0.3, h); return [['spine', 1 - t], ['chest', t]]; }
    if (h < 0.47) return [['chest', 1]];
    const t = sm(0.47, 0.52, h);
    return [['chest', 1 - t * 0.6], ['neck', t * 0.6]];
  };
}

export function headCenter(rig: Rig): THREE.Vector3 {
  return new THREE.Vector3(0, rig.p.headR * 0.86, 0.012);
}

/** Deformação anime da cabeça (queixo afinado, crânio amplo). Aplicada à cabeça e ao decalque do rosto. */
export function deformHead(v: THREE.Vector3, R: number): void {
  const y = v.y / R;
  v.z *= 0.95;
  if (y < -0.15) {
    const k = Math.pow((-y - 0.15) / 0.85, 1.25);
    v.x *= 1 - 0.42 * k;
    v.z *= 1 - 0.18 * k;
    if (v.z > 0) v.z += R * 0.06 * k;
  }
  if (y > 0.3) v.z -= R * 0.03 * (y - 0.3);
}

export function buildHeadGeometry(R: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(R, 32, 24);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); deformHead(v, R); pos.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}

export function buildFaceGeometry(R: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(R * 1.004, 40, 28, Math.PI / 2 - 1.0, 2.0, 0.92, 1.3);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); deformHead(v, R * 1.004); pos.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}

export function buildBody(a: AppearanceConfig, rig: Rig, b: SkinnedBuilder, c: Palette): void {
  const p = rig.p;
  const fem = a.body === 'fem' ? 1 : a.body === 'neutro' ? 0.5 : 0;
  const bf = 0.88 + a.build * 0.3;
  const paint = painter(a, c, p.hipsY);
  const col = (part: Part) => (w: THREE.Vector3, l: THREE.Vector3) => paint(part, w, l)[0];
  const sur = (part: Part) => (w: THREE.Vector3, l: THREE.Vector3) => paint(part, w, l)[1];
  const m4 = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

  // ---------------- tronco
  const chestR = (0.152 + (1 - fem) * 0.018) * bf;
  const waistR = (0.128 - fem * 0.018) * (0.92 + a.build * 0.16);
  const hipR = (0.148 + fem * 0.024) * (0.94 + a.build * 0.12);
  const profile: [number, number][] = [
    [-0.105, 0.001], [-0.095, 0.08], [-0.06, hipR * 0.93], [-0.01, hipR], [0.07, (hipR + waistR) / 2], [0.14, waistR],
    [0.22, (waistR + chestR) / 2], [0.3, chestR * 0.98], [0.36, chestR], [0.42, chestR * 0.93], [0.46, chestR * 0.62], [0.485, 0.055], [0.5, 0.001],
  ];
  const dense: [number, number][] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [y0, r0] = profile[i];
    const [y1, r1] = profile[i + 1];
    for (let k = 0; k < 3; k++) { const t = k / 3; const st = t * t * (3 - 2 * t); dense.push([y0 + (y1 - y0) * t, r0 + (r1 - r0) * st]); }
  }
  dense.push(profile[profile.length - 1]);
  const torso = new THREE.LatheGeometry(dense.map(([y, r]) => new THREE.Vector2(r, y)), 44);
  torso.scale(1.05, 1, 0.68);
  torso.computeVertexNormals();
  b.add(torso, { bone: 'hips', color: col('torso'), surface: sur('torso'), weights: torsoWeights(p.hipsY) });
  if (fem > 0.5) {
    for (const sx of [1, -1]) {
      const bust = new THREE.SphereGeometry(0.06, 16, 12);
      b.add(bust, { bone: 'chest', color: col('bust'), surface: sur('bust'), matrix: m4(sx * 0.058, 0.04, 0.072, 1, 0.82, 0.7) });
    }
  }
  // ---------------- pescoço e cabeça
  const neck = limb(0.11, [[0, 0.052], [0.5, 0.046], [1, 0.05]], 14);
  neck.rotateX(Math.PI);
  b.add(neck, { bone: 'neck', color: col('neck'), surface: sur('neck'), weights: (l) => { const t = l.y / 0.11; return [['neck', 1 - Math.max(0, t - 0.6)], ['head', Math.max(0, t - 0.6)], ['chest', t < 0.15 ? 0.3 : 0]]; } });
  const R = p.headR;
  const hc = headCenter(rig);
  b.add(buildHeadGeometry(R), { bone: 'head', color: c.skin, surface: SURF.SKIN, matrix: m4(hc.x, hc.y, hc.z) });
  for (const sx of [1, -1]) {
    const ear = new THREE.SphereGeometry(0.024, 10, 8);
    b.add(ear, { bone: 'head', color: c.skin, surface: SURF.SKIN, matrix: m4(sx * R * 0.93, hc.y - R * 0.05, hc.z - R * 0.08, 0.45, 1, 0.75) });
  }

  // ---------------- braços
  for (const [s, sx] of [['L', 1], ['R', -1]] as const) {
    const ua = `upperArm${s}` as BoneName, fa = `forearm${s}` as BoneName, hd = `hand${s}` as BoneName, sh = `shoulder${s}` as BoneName;
    const deltoid = new THREE.SphereGeometry(0.06 * bf, 14, 10);
    b.add(deltoid, { bone: ua, color: col('deltoid'), surface: sur('deltoid'), matrix: m4(sx * 0.005, -0.02, 0, 1, 1.15, 0.95), weights: () => [[ua, 0.75], [sh, 0.25]] });
    const upper = limb(p.upperArm, [[0, 0.05 * bf], [0.35, 0.052 * bf], [0.75, 0.044 * bf], [1, 0.04]], 14, 0.95);
    b.add(upper, { bone: ua, color: col('upperArm'), surface: sur('upperArm'), weights: limbWeights(ua, sh, p.upperArm, 0.18, 0.35) });
    const fore = limb(p.forearm, [[0, 0.041], [0.3, 0.045 * bf], [0.85, 0.032], [1, 0.03]], 14, 0.9);
    b.add(fore, { bone: fa, color: col('forearm'), surface: sur('forearm'), weights: limbWeights(fa, ua, p.forearm, 0.2, 0.5) });
    // mão estilizada: palma + dedos + polegar
    const palm = new THREE.SphereGeometry(0.042, 12, 10);
    b.add(palm, { bone: hd, color: col('hand'), surface: sur('hand'), matrix: m4(0, -0.045, 0.004, 0.95, 1.15, 0.6), weights: () => [[hd, 0.85], [fa, 0.15]] });
    const fingers = new THREE.CapsuleGeometry(0.026, 0.05, 4, 10);
    b.add(fingers, { bone: hd, color: col('hand'), surface: sur('hand'), matrix: m4(0, -0.098, 0.012, 1.2, 0.85, 0.7, 0.25) });
    const thumb = new THREE.CapsuleGeometry(0.014, 0.04, 4, 8);
    b.add(thumb, { bone: hd, color: col('hand'), surface: sur('hand'), matrix: m4(-sx * 0.025, -0.055, 0.03, 1, 1, 1, 0.6, 0, -sx * 0.5) });
  }

  // ---------------- pernas
  for (const [s] of [['L'], ['R']] as const) {
    const th = `thigh${s}` as BoneName, sn = `shin${s}` as BoneName, ft = `foot${s}` as BoneName;
    const thigh = limb(p.thigh, [[0, (0.082 + fem * 0.01) * bf], [0.3, 0.078 * bf], [0.8, 0.056], [1, 0.05]], 16, 0.95);
    b.add(thigh, { bone: th, color: col('thigh'), surface: sur('thigh'), weights: limbWeights(th, 'hips', p.thigh, 0.2, 0.45) });
    const shin = limb(p.shin, [[0, 0.05], [0.28, 0.056 * bf], [0.8, 0.038], [1, 0.035]], 14, 0.95);
    b.add(shin, { bone: sn, color: col('shin'), surface: sur('shin'), weights: limbWeights(sn, th, p.shin, 0.18, 0.5) });
    // pé / bota
    const sole = new THREE.SphereGeometry(0.06, 14, 10);
    b.add(sole, { bone: ft, color: col('foot'), surface: sur('foot'), matrix: m4(0, -0.04, 0.055, 0.78, 0.6, 1.75), weights: () => [[ft, 1]] });
    const heel = new THREE.SphereGeometry(0.045, 12, 8);
    b.add(heel, { bone: ft, color: col('foot'), surface: sur('foot'), matrix: m4(0, -0.035, -0.02, 0.95, 0.9, 1) });
  }

  buildOutfitExtras(a, rig, b, c, m4);
}

function buildOutfitExtras(a: AppearanceConfig, rig: Rig, b: SkinnedBuilder, c: Palette, m4: (...n: number[]) => THREE.Matrix4): void {
  const p = rig.p;
  const waist = (0.13 - (a.body === 'fem' ? 0.016 : 0)) * (0.92 + a.build * 0.16);
  const legW = (topY: number) => (_l: THREE.Vector3, w: THREE.Vector3): Weights => {
    const side: BoneName = w.x >= 0 ? 'thighL' : 'thighR';
    const t = Math.min(1, Math.max(0, (p.hipsY + topY - w.y) / 0.5));
    return [['hips', 1 - t * 0.75], [side, t * 0.75]];
  };
  const skirt = (len: number, r0: number, r1: number, color: THREE.Color, surface: number, open = 0, hem?: THREE.Color, topY = 0.08) => {
    const pts: THREE.Vector2[] = [];
    for (let i = 8; i >= 0; i--) { const t = i / 8; pts.push(new THREE.Vector2(r0 + (r1 - r0) * Math.pow(t, 0.8), -t * len)); }
    const g = new THREE.LatheGeometry(pts, 32, open ? Math.PI / 2 + open / 2 : 0, open ? Math.PI * 2 - open : Math.PI * 2);
    g.scale(1.08, 1, 0.78);
    const geo = g.toNonIndexed();
    geo.computeVertexNormals();
    b.add(geo, {
      bone: 'hips', color, surface, matrix: m4(0, topY, 0), weights: legW(topY),
      perVertex: hem ? (_i, w) => (w.y < p.hipsY + topY - len + 0.03 ? { color: hem, surface: 4 } : undefined) : undefined,
    });
    // face interna (tecido de duas faces)
    const inner = geo.clone();
    const ip = inner.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < ip.count; i += 3) { const x = ip.getX(i + 1), y = ip.getY(i + 1), z = ip.getZ(i + 1); ip.setXYZ(i + 1, ip.getX(i + 2), ip.getY(i + 2), ip.getZ(i + 2)); ip.setXYZ(i + 2, x, y, z); }
    inner.computeVertexNormals();
    b.add(inner, { bone: 'hips', color: color.clone().multiplyScalar(0.6), surface, matrix: m4(0, topY, 0).multiply(new THREE.Matrix4().makeScale(0.985, 1, 0.985)), weights: legW(topY) });
  };
  const belt = (y: number, color: THREE.Color, surface: number, thick = 0.018) => {
    const g = new THREE.TorusGeometry(waist * 1.08, thick, 8, 32);
    g.rotateX(Math.PI / 2);
    g.scale(1.06, 1, 0.74);
    b.add(g, { bone: 'hips', color, surface, matrix: m4(0, y, 0), weights: () => [['hips', 0.7], ['spine', 0.3]] });
  };
  const bellSleeve = (len: number, r1: number, color: THREE.Color, surface: number, bone: 'upperArm' | 'forearm') => {
    for (const s of ['L', 'R'] as const) {
      const pts = [new THREE.Vector2(r1, -len), new THREE.Vector2(0.06, -len * 0.4), new THREE.Vector2(0.05, 0)];
      const g = new THREE.LatheGeometry(pts, 18).toNonIndexed();
      g.computeVertexNormals();
      const bn = `${bone}${s}` as BoneName;
      const off = bone === 'forearm' ? -0.02 : -p.upperArm * 0.45;
      b.add(g, { bone: bn, color, surface, matrix: m4(0, off, 0, 1, 1, 0.9) });
      const inner = g.clone();
      const ip = inner.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < ip.count; i += 3) { const x = ip.getX(i + 1), y = ip.getY(i + 1), z = ip.getZ(i + 1); ip.setXYZ(i + 1, ip.getX(i + 2), ip.getY(i + 2), ip.getZ(i + 2)); ip.setXYZ(i + 2, x, y, z); }
      inner.computeVertexNormals();
      b.add(inner, { bone: bn, color: color.clone().multiplyScalar(0.55), surface, matrix: m4(0, off, 0, 0.97, 1, 0.87) });
    }
  };
  const collar = (color: THREE.Color, surface: number, h = 0.07) => {
    const pts = [new THREE.Vector2(0.065, 0), new THREE.Vector2(0.075, h * 0.6), new THREE.Vector2(0.085, h)];
    const g = new THREE.LatheGeometry(pts, 20, Math.PI / 2 + 0.6, Math.PI * 2 - 1.2).toNonIndexed();
    g.computeVertexNormals();
    b.add(g, { bone: 'chest', color, surface, matrix: m4(0, p.neck - 0.02, -0.005, 1, 1, 0.85), weights: () => [['chest', 0.6], ['neck', 0.4]] });
  };

  switch (a.outfit) {
    case 'gi': belt(0.09, c.accent, SURF.CLOTH, 0.022); break;
    case 'casaco':
      skirt(0.56, waist * 1.12, 0.3, c.primary, SURF.CLOTH, 0.5, c.accent);
      belt(0.08, c.dark, SURF.LEATHER);
      collar(c.primary, SURF.CLOTH, 0.09);
      break;
    case 'armadura': {
      skirt(0.2, waist * 1.15, 0.2, c.secondary, SURF.METAL, 0, c.accent);
      belt(0.1, c.dark, SURF.LEATHER, 0.026);
      const plate = new THREE.SphereGeometry(0.16, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
      plate.rotateX(Math.PI / 2);
      b.add(plate, { bone: 'chest', color: c.secondary, surface: SURF.METAL, matrix: m4(0, 0.05, 0.035, 1.05, 1.1, 0.45) });
      break;
    }
    case 'manto':
      skirt(0.88, waist * 1.12, 0.36, c.primary, SURF.CLOTH, 0.25, c.accent);
      bellSleeve(0.2, 0.085, c.primary, SURF.CLOTH, 'forearm');
      collar(c.secondary, SURF.SILK, 0.1);
      break;
    case 'traje': belt(0.1, c.accent, SURF.EMISSIVE, 0.008); break;
    case 'quimono':
      skirt(0.8, waist * 1.12, 0.34, c.secondary, SURF.CLOTH, 0, c.accent, 0.04);
      belt(0.12, c.accent, SURF.SILK, 0.04);
      bellSleeve(0.26, 0.095, c.primary, SURF.SILK, 'upperArm');
      break;
    case 'jaqueta':
      collar(c.primary, SURF.LEATHER, 0.08);
      belt(0.05, c.dark, SURF.LEATHER);
      break;
  }
}
