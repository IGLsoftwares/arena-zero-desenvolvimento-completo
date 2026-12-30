import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AppearanceConfig, ClassId, WeaponId } from '@arena-zero/shared';
import { CLASSES } from '@arena-zero/shared';
import { SURF } from '../engine/materials';
import { deformHead, headCenter, type Palette } from './body';
import type { SkinnedBuilder } from './meshBuilder';
import type { Rig } from './skeleton';

/** Geometria com atributos de cor/superfície para o material de adereços (não skinned). */
function painted(g: THREE.BufferGeometry, color: THREE.Color, surface: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; s[i] = surface; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('surface', new THREE.BufferAttribute(s, 1));
  // todos os adereços compartilham o mesmo conjunto de atributos (necessário para mesclar)
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  return geo;
}

export interface WeaponBuild {
  object: THREE.Object3D;
  hand: 'L' | 'R' | 'forearmL';
  /** pontos para rastros de corte (espaço local do objeto) */
  tip: THREE.Object3D;
  base: THREE.Object3D;
  glow?: THREE.Mesh;
}

export function resolveWeapon(a: AppearanceConfig, classId: ClassId): WeaponId {
  const w = a.weapon === 'auto' ? CLASSES[classId].defaultWeapon : a.weapon;
  // luvas de boxe/MMA substituem as manoplas (as duas no mesmo punho se atravessariam)
  if (w === 'manoplas' && (a.gloves === 'boxe' || a.gloves === 'mma')) return 'nenhuma';
  return w;
}

/**
 * Armas montadas no espaço local do osso da mão: o cabo atravessa a mão e a lâmina aponta para +Z
 * (para frente quando o braço está relaxado).
 */
export function buildWeapons(weapon: WeaponId, c: Palette, mat: THREE.Material): WeaponBuild[] {
  const out: WeaponBuild[] = [];
  const steel = new THREE.Color('#c9d2dc');
  const darkSteel = new THREE.Color('#5a6270');
  const wrap = c.dark.clone().lerp(new THREE.Color('#222'), 0.5);
  const mk = (parts: THREE.BufferGeometry[], hand: WeaponBuild['hand'], tipZ: number, baseZ: number, rot?: THREE.Euler, pos?: THREE.Vector3) => {
    const g = mergeGeometries(parts)!;
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    const holder = new THREE.Group();
    holder.add(mesh);
    if (rot) holder.rotation.copy(rot);
    if (pos) holder.position.copy(pos);
    const tip = new THREE.Object3D(); tip.position.set(0, 0, tipZ);
    const base = new THREE.Object3D(); base.position.set(0, 0, baseZ);
    holder.add(tip, base);
    const w: WeaponBuild = { object: holder, hand, tip, base };
    out.push(w);
    return w;
  };
  const tr = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g;
  };
  const grip = new THREE.Vector3(0, -0.075, 0.0);

  switch (weapon) {
    case 'katana': {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(0.028, 0); shape.quadraticCurveTo(0.034, 0.5, 0.012, 0.92); shape.lineTo(-0.004, 0.97); shape.quadraticCurveTo(0.006, 0.5, 0, 0);
      const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 12 });
      blade.translate(-0.014, 0, -0.003);
      blade.rotateX(Math.PI / 2);
      blade.rotateZ(Math.PI / 2);
      const edge = new THREE.BoxGeometry(0.002, 0.004, 0.88);
      const parts = [
        painted(tr(blade, 0, 0, 0.1), steel, SURF.METAL),
        painted(tr(edge, 0, -0.018, 0.55), c.accent, SURF.EMISSIVE),
        painted(tr(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 16), 0, 0, 0.09, Math.PI / 2), c.accent, SURF.METAL),
        painted(tr(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 10), 0, 0, -0.03, Math.PI / 2), wrap, SURF.LEATHER),
      ];
      mk(parts, 'R', 1.05, 0.12, undefined, grip);
      break;
    }
    case 'montante': {
      const parts = [
        painted(tr(new THREE.BoxGeometry(0.11, 0.022, 1.25), 0, 0, 0.75), steel, SURF.METAL),
        painted(tr(new THREE.ConeGeometry(0.056, 0.16, 4), 0, 0, 1.45, Math.PI / 2, 0, Math.PI / 4), steel, SURF.METAL),
        painted(tr(new THREE.BoxGeometry(0.012, 0.026, 1.1), 0, 0, 0.75), c.accent, SURF.EMISSIVE),
        painted(tr(new THREE.BoxGeometry(0.34, 0.05, 0.05), 0, 0, 0.11), darkSteel, SURF.METAL),
        painted(tr(new THREE.CylinderGeometry(0.02, 0.02, 0.32, 10), 0, 0, -0.05, Math.PI / 2), wrap, SURF.LEATHER),
        painted(tr(new THREE.SphereGeometry(0.04, 10, 8), 0, 0, -0.23), c.accent, SURF.METAL),
      ];
      mk(parts, 'R', 1.5, 0.15, undefined, grip);
      break;
    }
    case 'cajado': {
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 2), new THREE.MeshBasicMaterial({ color: c.glow.clone().multiplyScalar(3.5), toneMapped: false }));
      const parts = [
        painted(tr(new THREE.CylinderGeometry(0.018, 0.024, 1.7, 10), 0, 0, 0.25, Math.PI / 2), new THREE.Color('#4a3424'), SURF.LEATHER),
        painted(tr(new THREE.TorusGeometry(0.12, 0.012, 8, 28, Math.PI * 1.5), 0, 0, 1.15, 0, Math.PI / 2, Math.PI * 0.75), c.accent, SURF.METAL),
        painted(tr(new THREE.CylinderGeometry(0.03, 0.022, 0.08, 10), 0, 0, 1.06, Math.PI / 2), c.accent, SURF.METAL),
        painted(tr(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 10), 0, 0, -0.55, Math.PI / 2), c.accent, SURF.METAL),
      ];
      const w = mk(parts, 'R', 1.2, -0.5, undefined, grip);
      orb.position.set(0, 0, 1.17);
      w.object.add(orb);
      w.glow = orb;
      break;
    }
    case 'tomo': {
      const book = [
        painted(tr(new THREE.BoxGeometry(0.2, 0.05, 0.26), 0, 0, 0), c.primary.clone().multiplyScalar(0.6), SURF.LEATHER),
        painted(tr(new THREE.BoxGeometry(0.19, 0.035, 0.25), 0.006, 0, 0), new THREE.Color('#efe6d0'), SURF.CLOTH),
        painted(tr(new THREE.TorusGeometry(0.05, 0.006, 6, 20), 0, 0.028, 0, Math.PI / 2), c.accent, SURF.EMISSIVE),
      ];
      const w = mk(book, 'L', 0.15, -0.1, new THREE.Euler(0.2, 0, Math.PI / 2), new THREE.Vector3(0, -0.11, 0.06));
      const rune = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.006, 6, 6), new THREE.MeshBasicMaterial({ color: c.glow.clone().multiplyScalar(3), toneMapped: false }));
      rune.position.set(0, 0.16, 0);
      w.object.add(rune);
      w.glow = rune;
      break;
    }
    case 'adagas': {
      for (const hand of ['L', 'R'] as const) {
        const parts = [
          painted(tr(new THREE.ConeGeometry(0.026, 0.34, 4), 0, 0, 0.24, Math.PI / 2, 0, Math.PI / 4), steel, SURF.METAL),
          painted(tr(new THREE.BoxGeometry(0.003, 0.012, 0.3), 0, 0, 0.22), c.accent, SURF.EMISSIVE),
          painted(tr(new THREE.BoxGeometry(0.1, 0.022, 0.022), 0, 0, 0.06), darkSteel, SURF.METAL),
          painted(tr(new THREE.CylinderGeometry(0.014, 0.016, 0.12, 8), 0, 0, -0.01, Math.PI / 2), wrap, SURF.LEATHER),
        ];
        mk(parts, hand, 0.42, 0.08, undefined, grip);
      }
      break;
    }
    case 'escudo': {
      const shield = [
        painted(tr(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 32), 0, 0, 0, 0, 0, Math.PI / 2), c.secondary, SURF.METAL),
        painted(tr(new THREE.TorusGeometry(0.3, 0.022, 8, 40), 0, 0, 0, 0, Math.PI / 2), c.accent, SURF.METAL),
        painted(tr(new THREE.SphereGeometry(0.08, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.02, 0, 0, 0, 0, -Math.PI / 2), c.accent, SURF.METAL),
        painted(tr(new THREE.TorusGeometry(0.17, 0.008, 6, 40), 0.02, 0, 0, 0, Math.PI / 2), c.accent, SURF.EMISSIVE),
      ];
      mk(shield, 'forearmL', 0.3, -0.3, undefined, new THREE.Vector3(0.07, -0.14, 0));
      const mace = [
        painted(tr(new THREE.CylinderGeometry(0.018, 0.022, 0.55, 10), 0, 0, 0.18, Math.PI / 2), wrap, SURF.LEATHER),
        painted(tr(new THREE.DodecahedronGeometry(0.09, 0), 0, 0, 0.5), darkSteel, SURF.METAL),
        painted(tr(new THREE.TorusGeometry(0.07, 0.012, 6, 16), 0, 0, 0.5), c.accent, SURF.EMISSIVE),
      ];
      mk(mace, 'R', 0.58, 0.4, undefined, grip);
      break;
    }
    case 'lanterna': {
      const frame = [
        painted(tr(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), 0, 0, 0.12, Math.PI / 2), new THREE.Color('#3a2418'), SURF.LEATHER),
        painted(tr(new THREE.TorusGeometry(0.06, 0.008, 6, 16), 0, -0.04, 0.38, Math.PI / 2), c.accent, SURF.METAL),
        painted(tr(new THREE.ConeGeometry(0.09, 0.06, 6), 0, 0.03, 0.38), c.accent, SURF.METAL),
      ];
      const w = mk(frame, 'R', 0.38, 0.1, undefined, grip);
      const paper = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), new THREE.MeshBasicMaterial({ color: c.glow.clone().multiplyScalar(2.6), toneMapped: false, transparent: true, opacity: 0.95 }));
      paper.scale.set(1, 1.25, 1);
      paper.position.set(0, -0.08, 0.38);
      w.object.add(paper);
      w.glow = paper;
      break;
    }
    default:
      break;
  }
  return out;
}

/** Acessórios skinned (cachecol, faixa, ombreiras, capa, máscara, chifres, visor, brincos). */
export function buildAccessories(a: AppearanceConfig, rig: Rig, b: SkinnedBuilder, c: Palette): { chains: string[]; detached: { bone: string; object: THREE.Object3D; kind: string }[] } {
  const R = rig.p.headR;
  const hc = headCenter(rig);
  const chains: string[] = [];
  const detached: { bone: string; object: THREE.Object3D; kind: string }[] = [];
  const m4 = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  for (const acc of a.accessories) {
    switch (acc) {
      case 'cachecol': {
        const ring = new THREE.TorusGeometry(0.075, 0.03, 10, 24);
        ring.rotateX(Math.PI / 2);
        b.add(ring, { bone: 'neck', color: c.accent, surface: SURF.CLOTH, matrix: m4(0, 0.03, 0, 0.15, 0, 0, 1, 1, 0.9), weights: () => [['neck', 0.6], ['chest', 0.4]] });
        // cauda do cachecol (cadeia)
        const tail = new THREE.BoxGeometry(0.07, 0.42, 0.012, 1, 8, 1);
        tail.translate(0, -0.21, 0);
        const off = rig.bind.scarf0.clone().sub(rig.bind.neck);
        b.add(tail, {
          bone: 'neck', color: c.accent, surface: SURF.CLOTH, matrix: m4(off.x, off.y, off.z),
          weights: (l) => { const t = Math.min(1, Math.max(0, -(l.y - off.y) / 0.42)); return t < 0.4 ? [['scarf0', 1 - t], ['scarf1', t]] : [['scarf1', 1 - (t - 0.4)], ['scarf2', t - 0.4 + 0.2]]; },
        });
        chains.push('scarf');
        break;
      }
      case 'faixa': {
        // faixa na testa: acima das sobrancelhas, acompanhando o crânio
        const band = new THREE.TorusGeometry(R * 0.93, 0.016, 6, 32);
        band.rotateX(Math.PI / 2 - 0.18);
        b.add(band, { bone: 'head', color: c.accent, surface: SURF.CLOTH, matrix: m4(hc.x, hc.y + R * 0.58, hc.z - R * 0.04, 0, 0, 0, 1.02, 1, 0.98) });
        for (const s of [-1, 1]) {
          const t = new THREE.BoxGeometry(0.03, 0.16, 0.006);
          t.translate(0, -0.08, 0);
          b.add(t, { bone: 'head', color: c.accent, surface: SURF.CLOTH, matrix: m4(s * 0.02, hc.y + R * 0.5, hc.z - R * 0.98, 0.5, 0, s * 0.35) });
        }
        break;
      }
      case 'ombreiras': {
        for (const s of ['L', 'R'] as const) {
          const sx = s === 'L' ? 1 : -1;
          const pad = new THREE.SphereGeometry(0.085, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
          b.add(pad, { bone: `upperArm${s}`, color: c.secondary, surface: SURF.METAL, matrix: m4(sx * 0.01, 0.0, 0, 0, 0, -sx * 0.35, 1.1, 0.8, 1.05), weights: () => [[`upperArm${s}`, 0.65], [`shoulder${s}`, 0.35]] });
          const trim = new THREE.TorusGeometry(0.085, 0.008, 6, 24);
          trim.rotateX(Math.PI / 2);
          b.add(trim, { bone: `upperArm${s}`, color: c.accent, surface: SURF.EMISSIVE, matrix: m4(sx * 0.01, 0.0, 0, 0, 0, -sx * 0.35, 1.1, 1, 1.05), weights: () => [[`upperArm${s}`, 0.65], [`shoulder${s}`, 0.35]] });
        }
        break;
      }
      case 'capa': {
        const cape = new THREE.PlaneGeometry(0.42, 1.0, 4, 10);
        cape.translate(0, -0.5, 0);
        const pos = cape.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i), x = pos.getX(i);
          pos.setX(i, x * (1 + -y * 0.6));
          pos.setZ(i, -Math.abs(x) * 0.25 - 0.01);
        }
        cape.computeVertexNormals();
        const off = rig.bind.cape0.clone().sub(rig.bind.chest);
        const capeGeo = cape.toNonIndexed();
        const flip = capeGeo.clone();
        const fp = flip.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < fp.count; i += 3) { const x = fp.getX(i + 1), y = fp.getY(i + 1), z = fp.getZ(i + 1); fp.setXYZ(i + 1, fp.getX(i + 2), fp.getY(i + 2), fp.getZ(i + 2)); fp.setXYZ(i + 2, x, y, z); }
        flip.computeVertexNormals();
        const cw = (l: THREE.Vector3): [import('./skeleton').BoneName, number][] => {
          const t = Math.min(0.999, Math.max(0, -(l.y - off.y) / 1.0)) * 3;
          const k = Math.floor(t);
          const bones = ['cape0', 'cape1', 'cape2', 'cape3'] as const;
          return [[bones[k], 1 - (t - k)], [bones[k + 1], t - k]];
        };
        b.add(capeGeo, { bone: 'chest', color: c.primary.clone().multiplyScalar(0.9), surface: SURF.CLOTH, matrix: m4(off.x, off.y, off.z), weights: cw });
        b.add(flip, { bone: 'chest', color: c.accent.clone().multiplyScalar(0.5), surface: SURF.SILK, matrix: m4(off.x, off.y, off.z + 0.004), weights: cw });
        chains.push('cape');
        break;
      }
      case 'mascara': {
        // máscara cobrindo boca e queixo (segue a mesma deformação anime da cabeça)
        const mask = new THREE.SphereGeometry(R * 1.03, 28, 10, Math.PI / 2 - 1.05, 2.1, Math.PI * 0.6, Math.PI * 0.22);
        const mp = mask.getAttribute('position') as THREE.BufferAttribute;
        const mv = new THREE.Vector3();
        for (let i = 0; i < mp.count; i++) { mv.fromBufferAttribute(mp, i); deformHead(mv, R * 1.03); mp.setXYZ(i, mv.x, mv.y, mv.z); }
        mask.computeVertexNormals();
        b.add(mask, { bone: 'head', color: c.dark.clone().lerp(new THREE.Color('#101014'), 0.5), surface: SURF.CLOTH, matrix: m4(hc.x, hc.y, hc.z + 0.003) });
        break;
      }
      case 'chifres': {
        for (const s of [-1, 1]) {
          const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.06, 0.12, -0.04), new THREE.Vector3(s * 0.02, 0.2, -0.12));
          const g = new THREE.TubeGeometry(curve, 10, 0.022, 8, false);
          const p = g.getAttribute('position') as THREE.BufferAttribute;
          // afina o chifre da base para a ponta (cada anel tem 9 vértices)
          for (let i = 0; i < p.count; i++) {
            const t = Math.floor(i / 9) / 10;
            const ctr = curve.getPoint(t);
            const k = 1 - t * 0.85;
            p.setXYZ(i, ctr.x + (p.getX(i) - ctr.x) * k, ctr.y + (p.getY(i) - ctr.y) * k, ctr.z + (p.getZ(i) - ctr.z) * k);
          }
          g.computeVertexNormals();
          b.add(g, { bone: 'head', color: new THREE.Color('#1a1420'), surface: SURF.METAL, matrix: m4(s * R * 0.55, hc.y + R * 0.75, hc.z + R * 0.1) });
        }
        break;
      }
      case 'visor': {
        const v = new THREE.SphereGeometry(R * 1.06, 24, 6, Math.PI / 2 - 0.9, 1.8, Math.PI * 0.44, Math.PI * 0.12);
        b.add(v, { bone: 'head', color: c.accent, surface: SURF.EMISSIVE, matrix: m4(hc.x, hc.y, hc.z) });
        break;
      }
      case 'brincos': {
        for (const s of [-1, 1]) {
          const e = new THREE.OctahedronGeometry(0.012, 0);
          e.scale(1, 1.8, 1);
          b.add(e, { bone: 'head', color: c.accent, surface: SURF.EMISSIVE, matrix: m4(s * R * 0.95, hc.y - R * 0.38, hc.z - R * 0.05) });
        }
        break;
      }
      case 'aureola': {
        const halo = new THREE.Mesh(new THREE.TorusGeometry(R * 0.85, 0.008, 8, 48), new THREE.MeshBasicMaterial({ color: c.glow.clone().multiplyScalar(4), toneMapped: false }));
        halo.rotation.x = Math.PI / 2 - 0.25;
        halo.position.set(hc.x, hc.y + R * 1.45, hc.z - R * 0.2);
        detached.push({ bone: 'head', object: halo, kind: 'halo' });
        break;
      }
      case 'bone': {
        // boné: copa justa no crânio + aba para a frente
        const crown = new THREE.SphereGeometry(R * 1.12, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.42);
        b.add(crown, { bone: 'head', color: c.primary, surface: SURF.CLOTH, matrix: m4(hc.x, hc.y + R * 0.08, hc.z - R * 0.02) });
        const brim = new THREE.CylinderGeometry(R * 0.72, R * 0.72, 0.008, 24, 1, false, -Math.PI / 2, Math.PI);
        brim.scale(1, 1, 0.9);
        b.add(brim, { bone: 'head', color: c.accent, surface: SURF.CLOTH, matrix: m4(hc.x, hc.y + R * 0.5, hc.z + R * 0.62, -0.12) });
        const button = new THREE.SphereGeometry(0.012, 8, 6);
        b.add(button, { bone: 'head', color: c.accent, surface: SURF.CLOTH, matrix: m4(hc.x, hc.y + R * 1.2, hc.z - R * 0.02) });
        break;
      }
      case 'oculos': {
        // óculos escuros: duas lentes, ponte e hastes até as orelhas
        for (const s of [-1, 1]) {
          const lens = new THREE.CircleGeometry(R * 0.27, 18);
          b.add(lens, { bone: 'head', color: new THREE.Color('#0d0f14'), surface: SURF.METAL, matrix: m4(s * R * 0.33, hc.y - R * 0.02, hc.z + R * 0.99, 0, s * 0.18, 0, 1.15, 0.8, 1) });
          const rim = new THREE.TorusGeometry(R * 0.27, 0.0045, 5, 20);
          b.add(rim, { bone: 'head', color: c.accent, surface: SURF.METAL, matrix: m4(s * R * 0.33, hc.y - R * 0.02, hc.z + R * 0.995, 0, s * 0.18, 0, 1.15, 0.8, 1) });
          const arm = new THREE.CapsuleGeometry(0.003, R * 0.9, 2, 4);
          b.add(arm, { bone: 'head', color: c.accent, surface: SURF.METAL, matrix: m4(s * R * 0.9, hc.y, hc.z + R * 0.45, Math.PI / 2, 0, 0) });
        }
        const bridge = new THREE.CapsuleGeometry(0.004, R * 0.12, 2, 4);
        b.add(bridge, { bone: 'head', color: c.accent, surface: SURF.METAL, matrix: m4(0, hc.y + R * 0.04, hc.z + R * 1.0, 0, 0, Math.PI / 2) });
        break;
      }
      case 'colar': {
        // corrente no pescoço com pingente
        const nb = rig.bind.neck.clone().sub(rig.bind.chest);
        const chain = new THREE.TorusGeometry(0.075, 0.005, 6, 28);
        b.add(chain, { bone: 'chest', color: new THREE.Color('#e8c46a'), surface: SURF.METAL, matrix: m4(0, nb.y - 0.035, 0.03, Math.PI / 2 - 0.35, 0, 0, 1, 1.05, 1) });
        const pend = new THREE.OctahedronGeometry(0.016, 0);
        b.add(pend, { bone: 'chest', color: c.accent, surface: SURF.EMISSIVE, matrix: m4(0, nb.y - 0.085, 0.112, 0, 0, 0, 1, 1.4, 0.6) });
        break;
      }
      case 'pulseiras': {
        for (const s of ['L', 'R'] as const) {
          for (let i = 0; i < 2; i++) {
            const band = new THREE.TorusGeometry(0.036, 0.0055, 6, 18);
            b.add(band, { bone: `forearm${s}`, color: i ? c.accent : new THREE.Color('#e8c46a'), surface: i ? SURF.RUBBER : SURF.METAL, matrix: m4(0, -rig.p.forearm * (0.78 + i * 0.07), 0, Math.PI / 2, 0, 0) });
          }
        }
        break;
      }
      case 'capacete': {
        // protetor de cabeça de treino: casco acolchoado aberto no rosto + protetores de bochecha
        const shell = new THREE.SphereGeometry(R * 1.16, 28, 18, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.72);
        b.add(shell, { bone: 'head', color: c.accent, surface: SURF.LEATHER, matrix: m4(hc.x, hc.y + R * 0.02, hc.z - R * 0.02) });
        for (const s of [-1, 1]) {
          const cheek = new THREE.SphereGeometry(R * 0.32, 12, 10);
          b.add(cheek, { bone: 'head', color: c.accent, surface: SURF.LEATHER, matrix: m4(s * R * 0.78, hc.y - R * 0.42, hc.z + R * 0.42, 0, 0, 0, 0.55, 1, 0.9) });
        }
        const strap = new THREE.TorusGeometry(R * 0.72, 0.008, 5, 22, Math.PI);
        b.add(strap, { bone: 'head', color: new THREE.Color('#1a1a1f'), surface: SURF.RUBBER, matrix: m4(hc.x, hc.y - R * 0.55, hc.z + R * 0.1, 0, 0, Math.PI) });
        break;
      }
      case 'orbes': {
        const g = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const o = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 1), new THREE.MeshBasicMaterial({ color: c.glow.clone().multiplyScalar(4), toneMapped: false }));
          o.userData.phase = (i / 3) * Math.PI * 2;
          g.add(o);
        }
        detached.push({ bone: 'chest', object: g, kind: 'orbs' });
        break;
      }
    }
  }
  return { chains, detached };
}
