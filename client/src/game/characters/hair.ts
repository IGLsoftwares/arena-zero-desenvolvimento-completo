import * as THREE from 'three';
import type { AppearanceConfig } from '@arena-zero/shared';
import { SURF } from '../engine/materials';
import { headCenter } from './body';
import type { SkinnedBuilder, Weights } from './meshBuilder';
import type { BoneName, Rig } from './skeleton';

/**
 * Cabelos anime procedurais: calota + mechas afiladas (tubos achatados) com degradê raiz→ponta.
 * Mechas longas são ligadas a cadeias de ossos com física de mola.
 */
interface LockOpts {
  width: number;
  thick?: number;
  tipWidth?: number;
  chain?: BoneName[];
  /** fração do comprimento onde a mecha passa a seguir a cadeia */
  chainStart?: number;
}

export function buildHair(a: AppearanceConfig, rig: Rig, b: SkinnedBuilder): BoneName[][] {
  const R = rig.p.headR;
  const hcLocal = headCenter(rig);
  const hc = rig.bind.head.clone().add(hcLocal);
  const root = new THREE.Color(a.hairColor);
  const tip = new THREE.Color(a.hairTip);
  const usedChains: BoneName[][] = [];
  const S = SURF.SILK;

  const toLocal = (wp: THREE.Vector3) => wp.clone().sub(rig.bind.head);

  /** Gera uma mecha ao longo de pontos (espaço de mundo do bind). */
  const lock = (pts: THREE.Vector3[], o: LockOpts) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = 10;
    const ring = 6;
    const pos: number[] = [];
    const idx: number[] = [];
    const ts: number[] = [];
    const frames = curve.computeFrenetFrames(segs, false);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = curve.getPointAt(t);
      const radial = c.clone().sub(hc).normalize();
      const tan = frames.tangents[i];
      const side = new THREE.Vector3().crossVectors(tan, radial).normalize();
      const up = new THREE.Vector3().crossVectors(side, tan).normalize();
      const w = o.width * Math.pow(1 - t, 0.75) + (o.tipWidth ?? 0.002);
      const th = (o.thick ?? o.width * 0.45) * Math.pow(1 - t, 0.6) + 0.002;
      for (let k = 0; k < ring; k++) {
        const ang = (k / ring) * Math.PI * 2;
        const v = c.clone().addScaledVector(side, Math.cos(ang) * w).addScaledVector(up, Math.sin(ang) * th);
        pos.push(v.x, v.y, v.z);
        ts.push(t);
      }
    }
    for (let i = 0; i < segs; i++) for (let k = 0; k < ring; k++) {
      const a0 = i * ring + k, a1 = i * ring + ((k + 1) % ring), b0 = a0 + ring, b1 = a1 + ring;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
    // fecha a raiz
    const g = new THREE.BufferGeometry();
    const local = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      const l = toLocal(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]));
      local[i] = l.x; local[i + 1] = l.y; local[i + 2] = l.z;
    }
    g.setAttribute('position', new THREE.BufferAttribute(local, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const chain = o.chain;
    const cs = o.chainStart ?? 0.15;
    b.add(g, {
      bone: 'head', color: root, surface: S,
      perVertex: (i) => {
        const t = ts[i];
        const color = root.clone().lerp(tip, THREE.MathUtils.smoothstep(t, 0.45, 1.0));
        if (!chain) return { color };
        const u = Math.max(0, (t - cs) / (1 - cs));
        const f = u * chain.length;
        const k = Math.min(chain.length - 1, Math.floor(f));
        const frac = f - k;
        const w: Weights = u <= 0 ? [['head', 1]] : [[chain[k], 1 - frac * 0.5], [chain[Math.min(chain.length - 1, k + 1)], frac * 0.5], ['head', Math.max(0, 0.3 - u)]];
        return { color, weights: w };
      },
    });
  };

  /** ponto na superfície do couro cabeludo: theta a partir do topo, phi a partir da frente (+Z) */
  const scalp = (theta: number, phi: number, k = 1.06) =>
    new THREE.Vector3(Math.sin(theta) * Math.sin(phi) * R * k, Math.cos(theta) * R * k, Math.sin(theta) * Math.cos(phi) * R * k).add(hc);
  const out = (p: THREE.Vector3, d: number) => p.clone().add(p.clone().sub(hc).normalize().multiplyScalar(d));

  // calota
  const cap = new THREE.SphereGeometry(R * 1.1, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.5);
  {
    // linha do cabelo: na frente a calota sobe até a testa, deixando olhos e sobrancelhas à mostra
    const cp = cap.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const rr = R * 1.1;
    for (let i = 0; i < cp.count; i++) {
      v.fromBufferAttribute(cp, i);
      if (v.z <= 0) continue;
      const front = v.z / rr;
      const minY = rr * (0.18 + 0.32 * front * front);
      if (v.y < minY) {
        const horiz = Math.sqrt(Math.max(0, rr * rr - minY * minY));
        const len = Math.hypot(v.x, v.z) || 1;
        v.set((v.x / len) * horiz, minY, (v.z / len) * horiz);
        cp.setXYZ(i, v.x, v.y, v.z);
      }
    }
    cap.computeVertexNormals();
  }
  b.add(cap, { bone: 'head', color: root, surface: S, matrix: new THREE.Matrix4().makeTranslation(hcLocal.x, hcLocal.y, hcLocal.z - R * 0.02) });
  const back = new THREE.SphereGeometry(R * 1.09, 24, 14, Math.PI * 0.78, Math.PI * 1.44, Math.PI * 0.4, Math.PI * 0.36);
  b.add(back, { bone: 'head', color: root, surface: S, matrix: new THREE.Matrix4().makeTranslation(hcLocal.x, hcLocal.y, hcLocal.z) });

  const bangs = (n: number, len: number, spread = 1.3, width = 0.04) => {
    for (let i = 0; i < n; i++) {
      const phi = (i / (n - 1) - 0.5) * spread;
      const p0 = scalp(0.55, phi);
      const p1 = out(scalp(0.95, phi * 1.05), 0.03).add(new THREE.Vector3(0, 0, 0.02));
      const p2 = out(scalp(1.2 + len, phi * 1.08), 0.02);
      lock([p0, p1, p2], { width });
    }
  };

  switch (a.hairStyle) {
    case 'espetado': {
      const spikes = [[0.25, 2.2, 0.26], [0.35, 2.9, 0.24], [0.4, -2.6, 0.24], [0.55, 2.5, 0.22], [0.6, -2.2, 0.22], [0.5, 3.14, 0.25],
        [0.2, 1.2, 0.2], [0.25, -1.3, 0.2], [0.75, 1.8, 0.18], [0.75, -1.9, 0.18], [0.1, 0, 0.17], [0.9, 2.8, 0.16], [0.9, -2.9, 0.16]];
      for (const [th, ph, len] of spikes) {
        const p0 = scalp(th, ph, 0.95);
        const dir = p0.clone().sub(hc).normalize().add(new THREE.Vector3(0, 0.55, -0.25)).normalize();
        const p1 = p0.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3(0, 0.02, 0));
        const p2 = p0.clone().addScaledVector(dir, len);
        lock([p0, p1, p2], { width: 0.05, thick: 0.03 });
      }
      bangs(5, 0.0, 1.4, 0.034);
      break;
    }
    case 'longo': {
      bangs(6, 0.05, 1.5);
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
        const ph = s * (1.25 + i * 0.25);
        const p0 = scalp(0.7, ph); const p1 = out(scalp(1.5, ph), 0.02); const p2 = p1.clone().add(new THREE.Vector3(s * 0.02, -0.25, 0.02));
        lock([p0, p1, p2], { width: 0.035 });
      }
      for (let i = 0; i < 9; i++) {
        const ph = Math.PI + (i / 8 - 0.5) * 2.2;
        const p0 = scalp(0.6, ph);
        const p1 = out(scalp(1.45, ph), 0.03);
        const p2 = p1.clone().add(new THREE.Vector3(0, -0.22, -0.04));
        const p3 = p2.clone().add(new THREE.Vector3(0, -0.22, 0));
        lock([p0, p1, p2, p3], { width: 0.045, chain: ['hair1', 'hair2', 'hair3'], chainStart: 0.3 });
      }
      usedChains.push(['hair0', 'hair1', 'hair2', 'hair3']);
      break;
    }
    case 'rabo': {
      bangs(5, 0.02, 1.3);
      const tie = rig.bind.hair0.clone();
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2;
        const off = new THREE.Vector3(Math.cos(a0) * 0.025, 0, Math.sin(a0) * 0.02);
        const p0 = tie.clone().add(off);
        const p1 = rig.bind.hair1.clone().add(off.clone().multiplyScalar(1.6)).add(new THREE.Vector3(0, 0, -0.04));
        const p2 = rig.bind.hair2.clone().add(off.clone().multiplyScalar(1.2));
        const p3 = rig.bind.hair3.clone().add(off.clone().multiplyScalar(0.5)).add(new THREE.Vector3(0, -0.06, 0));
        lock([p0, p1, p2, p3], { width: 0.04, chain: ['hair0', 'hair1', 'hair2', 'hair3'], chainStart: 0.02 });
      }
      for (const s of [-1, 1]) { const p0 = scalp(0.9, s * 1.35); lock([p0, out(scalp(1.45, s * 1.4), 0.02), out(scalp(1.75, s * 1.35), 0.03)], { width: 0.026 }); }
      const ring = new THREE.TorusGeometry(0.03, 0.01, 6, 14);
      b.add(ring, { bone: 'head', color: new THREE.Color(a.hairTip), surface: SURF.EMISSIVE, matrix: new THREE.Matrix4().makeTranslation(...toLocal(tie).toArray()) });
      usedChains.push(['hair0', 'hair1', 'hair2', 'hair3']);
      break;
    }
    case 'curto': {
      for (let i = 0; i < 16; i++) {
        const th = 0.3 + (i % 4) * 0.22;
        const ph = (i / 16) * Math.PI * 2 + (i % 2) * 0.2;
        if (Math.abs(ph % (Math.PI * 2)) < 0.4 && th > 0.6) continue;
        const p0 = scalp(th, ph, 0.98);
        const p1 = out(scalp(th + 0.25, ph + 0.1), 0.03);
        const p2 = out(scalp(th + 0.45, ph + 0.2), 0.02);
        lock([p0, p1, p2], { width: 0.04 });
      }
      bangs(5, -0.05, 1.2, 0.03);
      break;
    }
    case 'chanel': {
      for (let i = 0; i < 18; i++) {
        const ph = (i / 18) * Math.PI * 2;
        const front = Math.cos(ph) > 0.55;
        const p0 = scalp(0.4, ph);
        const p1 = out(scalp(front ? 0.9 : 1.3, ph), 0.035);
        const p2 = out(scalp(front ? 1.15 : 1.75, ph), 0.0).add(new THREE.Vector3(0, -0.02, 0));
        lock([p0, p1, p2], { width: 0.05 });
      }
      break;
    }
    case 'moicano': {
      for (let i = 0; i < 8; i++) {
        const th = -0.1 + i * 0.28;
        const p0 = scalp(Math.abs(th), th < 0 ? 0 : Math.PI, 0.95);
        const tilt = new THREE.Vector3(0, 1, -0.4 - i * 0.05).normalize();
        lock([p0, p0.clone().addScaledVector(tilt, 0.12), p0.clone().addScaledVector(tilt, 0.22)], { width: 0.05, thick: 0.025 });
      }
      break;
    }
    case 'marias': {
      bangs(6, 0.02, 1.45);
      for (const [s, chain] of [[1, ['twinL0', 'twinL1', 'twinL2']], [-1, ['twinR0', 'twinR1', 'twinR2']]] as const) {
        const base = rig.bind[chain[0]].clone();
        for (let i = 0; i < 4; i++) {
          const a0 = (i / 4) * Math.PI * 2;
          const off = new THREE.Vector3(0, Math.cos(a0) * 0.02, Math.sin(a0) * 0.02);
          lock([base.clone().add(off), rig.bind[chain[1]].clone().add(off.clone().multiplyScalar(2)).add(new THREE.Vector3(s * 0.05, 0, 0)), rig.bind[chain[2]].clone().add(off).add(new THREE.Vector3(s * 0.02, -0.1, 0))], { width: 0.042, chain: [...chain], chainStart: 0.05 });
        }
        const knot = new THREE.SphereGeometry(0.035, 10, 8);
        b.add(knot, { bone: 'head', color: new THREE.Color(a.accent), surface: SURF.EMISSIVE, matrix: new THREE.Matrix4().makeTranslation(...toLocal(base).toArray()) });
        usedChains.push([...chain]);
      }
      break;
    }
    case 'franja': {
      for (let i = 0; i < 4; i++) {
        const ph = -0.6 + i * 0.35;
        const p0 = scalp(0.35, ph - 0.4);
        const p1 = out(scalp(0.95, ph + 0.15), 0.04);
        const p2 = out(scalp(1.4, ph + 0.45), 0.03);
        lock([p0, p1, p2], { width: 0.045 });
      }
      for (let i = 0; i < 10; i++) {
        const ph = Math.PI + (i / 9 - 0.5) * 3;
        lock([scalp(0.5, ph), out(scalp(1.1, ph), 0.03), out(scalp(1.4, ph), 0.0)], { width: 0.04 });
      }
      break;
    }
    case 'coque':
    default: {
      const bun = new THREE.SphereGeometry(0.06, 14, 10);
      const pos = toLocal(scalp(0.75, Math.PI, 1.15));
      b.add(bun, { bone: 'head', color: root, surface: S, matrix: new THREE.Matrix4().makeTranslation(pos.x, pos.y + 0.02, pos.z) });
      const tieR = new THREE.TorusGeometry(0.035, 0.012, 6, 14);
      b.add(tieR, { bone: 'head', color: new THREE.Color(a.accent), surface: SURF.EMISSIVE, matrix: new THREE.Matrix4().compose(new THREE.Vector3(pos.x, pos.y - 0.025, pos.z + 0.02), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2.4, 0, 0)), new THREE.Vector3(1, 1, 1)) });
      for (let i = 0; i < 3; i++) {
        const p0 = scalp(0.85, Math.PI + (i - 1) * 0.15, 1.2);
        lock([p0, p0.clone().add(new THREE.Vector3(0, -0.08, -0.05)), p0.clone().add(new THREE.Vector3(0, -0.2, -0.04))], { width: 0.03, chain: ['hair1', 'hair2'], chainStart: 0.3 });
      }
      for (const s of [-1, 1]) lock([scalp(0.6, s * 0.9), out(scalp(1.2, s * 1.2), 0.03), out(scalp(1.6, s * 1.15), 0.02)], { width: 0.022 });
      usedChains.push(['hair0', 'hair1', 'hair2', 'hair3']);
      break;
    }
  }
  return usedChains;
}
