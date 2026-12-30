import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { displace, fbm3, rng } from './procedural';

/** Geometrias procedurais de cenário. */

export function rock(seed: number, detail = 2): THREE.BufferGeometry {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail));
  const r = rng(seed);
  g.scale(1 + r() * 0.4, 0.6 + r() * 0.5, 1 + r() * 0.4);
  return displace(g, 0.28, 1.6, seed * 3.1);
}

export function pillar(radius: number, height: number, flutes = 16, broken = false, seed = 1): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const bh = height * 0.06;
  pts.push(new THREE.Vector2(0, 0), new THREE.Vector2(radius * 1.45, 0), new THREE.Vector2(radius * 1.45, bh * 0.6), new THREE.Vector2(radius * 1.2, bh), new THREE.Vector2(radius * 1.05, bh * 1.2));
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(radius * (1.05 - 0.08 * t), bh * 1.2 + (height - bh * 3.4) * t));
  }
  pts.push(new THREE.Vector2(radius * 1.15, height - bh * 1.6), new THREE.Vector2(radius * 1.5, height - bh), new THREE.Vector2(radius * 1.5, height), new THREE.Vector2(0, height));
  const g = new THREE.LatheGeometry(pts, flutes * 3);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const r = rng(seed);
  const cut = height * (0.45 + r() * 0.35);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const rr = Math.hypot(x, z);
    if (rr > 0.001 && y > bh * 1.3 && y < height - bh * 1.7) {
      const a = Math.atan2(z, x);
      const f = 1 - 0.045 * Math.max(0, Math.cos(a * flutes));
      pos.setXYZ(i, x * f, y, z * f);
    }
    if (broken && y > cut) {
      const jag = cut + (fbm3(x * 4 + seed, 0, z * 4) - 0.5) * height * 0.18;
      pos.setY(i, Math.min(y, jag));
    }
  }
  g.computeVertexNormals();
  return g;
}

export function treeTrunk(height: number, radius: number, seed: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const flare = 1 + Math.pow(1 - t, 5) * 1.6;
    pts.push(new THREE.Vector2(radius * flare * (1 - t * 0.55), t * height));
  }
  pts.push(new THREE.Vector2(0.001, height));
  const g = mergeVertices(new THREE.LatheGeometry(pts, 18));
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const root = Math.pow(Math.max(0, 1 - y / (height * 0.15)), 2) * Math.max(0, Math.cos(a * 5 + seed)) * radius * 1.2;
    const n = (fbm3(x * 2 + seed, y * 0.6, z * 2) - 0.5) * radius * 0.5;
    const rr = Math.hypot(x, z) || 1;
    const k = (rr + root + n) / rr;
    pos.setXYZ(i, x * k + Math.sin(y * 0.25 + seed) * 0.4 * (y / height), y, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export function canopy(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const b = mergeVertices(new THREE.IcosahedronGeometry(1, 2));
    const s = 1.4 + r() * 1.4;
    b.scale(s, s * 0.6, s);
    b.translate((r() - 0.5) * 4, (r() - 0.5) * 1.4, (r() - 0.5) * 4);
    parts.push(displace(b, 0.35, 1.3, seed + i));
  }
  const g = mergeGeometries(parts.map((p) => p.index ? p.toNonIndexed() : p))!;
  g.computeVertexNormals();
  return g;
}

export function crystal(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const c = new THREE.OctahedronGeometry(0.4, 0);
    c.scale(0.6 + r() * 0.5, 2 + r() * 2.5, 0.6 + r() * 0.5);
    c.rotateZ((r() - 0.5) * 0.9);
    c.rotateX((r() - 0.5) * 0.9);
    c.translate((r() - 0.5) * 0.8, 0.8, (r() - 0.5) * 0.8);
    parts.push(c);
  }
  return mergeGeometries(parts)!;
}

export function mushroomCap(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  g.scale(1, 0.55, 1);
  g.translate(0, 0.7, 0);
  return g;
}

export function mushroomStem(): THREE.BufferGeometry {
  const pts = [new THREE.Vector2(0.13, 0), new THREE.Vector2(0.1, 0.3), new THREE.Vector2(0.09, 0.6), new THREE.Vector2(0.12, 0.72), new THREE.Vector2(0, 0.72)];
  return new THREE.LatheGeometry(pts, 12);
}

export function grassBlade(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.06, 0.6, 1, 4);
  g.translate(0, 0.3, 0);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) * (1 - y / 0.65));
    pos.setZ(i, y * y * 0.25);
  }
  g.computeVertexNormals();
  const tuft: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const b = g.clone();
    b.rotateY((i / 5) * Math.PI * 2 + i);
    b.scale(1, 0.7 + (i % 3) * 0.25, 1);
    b.translate(Math.cos(i * 2.4) * 0.08, 0, Math.sin(i * 2.4) * 0.08);
    tuft.push(b);
  }
  return mergeGeometries(tuft)!;
}

export function arch(width: number, height: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const w = width / 2;
  s.moveTo(-w - 0.6, 0); s.lineTo(-w - 0.6, height + 0.8); s.lineTo(w + 0.6, height + 0.8); s.lineTo(w + 0.6, 0); s.lineTo(w, 0); s.lineTo(w, height - w);
  s.absarc(0, height - w, w, 0, Math.PI, false);
  s.lineTo(-w, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 18 });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function lanternGeometry(): THREE.BufferGeometry {
  const pts = [new THREE.Vector2(0.001, 0), new THREE.Vector2(0.18, 0.04), new THREE.Vector2(0.24, 0.25), new THREE.Vector2(0.18, 0.46), new THREE.Vector2(0.001, 0.5)];
  return new THREE.LatheGeometry(pts, 14);
}

/** Silhueta simples de espectador (plateia holográfica). */
export function spectator(): THREE.BufferGeometry {
  const body = new THREE.CapsuleGeometry(0.22, 0.6, 4, 8);
  body.translate(0, 0.55, 0);
  const head = new THREE.SphereGeometry(0.15, 10, 8);
  head.translate(0, 1.15, 0);
  return mergeGeometries([body.toNonIndexed(), head.toNonIndexed()])!;
}
