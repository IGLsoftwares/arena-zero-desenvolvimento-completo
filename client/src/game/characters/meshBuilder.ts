import * as THREE from 'three';
import type { BoneName, Rig } from './skeleton';

export type Weights = [BoneName, number][];
type ColorFn = (world: THREE.Vector3, local: THREE.Vector3) => THREE.Color;
type SurfFn = (world: THREE.Vector3, local: THREE.Vector3) => number;

export interface AddOpts {
  bone: BoneName;
  color: THREE.Color | ColorFn;
  surface: number | SurfFn;
  /** pesos de skinning por vértice (padrão: rígido no osso) */
  weights?: (local: THREE.Vector3, world: THREE.Vector3) => Weights;
  /** transformação local dentro do espaço do osso */
  matrix?: THREE.Matrix4;
  /** colore e define superfície por vértice com acesso ao parâmetro t (ex.: comprimento do fio) */
  perVertex?: (i: number, world: THREE.Vector3, local: THREE.Vector3) => { color?: THREE.Color; surface?: number; weights?: Weights } | void;
}

/**
 * Acumula partes procedurais em uma única geometria skinned (pose de bind),
 * com cor e tipo de superfície por vértice. Resultado: 1 draw call por material.
 */
export class SkinnedBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private surf: number[] = [];
  private si: number[] = [];
  private sw: number[] = [];
  private idx: number[] = [];
  private vcount = 0;

  constructor(readonly rig: Rig) {}

  get empty(): boolean { return this.vcount === 0; }

  add(geo: THREE.BufferGeometry, o: AddOpts): void {
    const g = geo;
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const u = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    if (!n) g.computeVertexNormals();
    const nn = g.getAttribute('normal') as THREE.BufferAttribute;
    const m = o.matrix ?? new THREE.Matrix4();
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const bindPos = this.rig.bind[o.bone];
    const local = new THREE.Vector3();
    const world = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    const base = this.vcount;
    for (let i = 0; i < p.count; i++) {
      local.fromBufferAttribute(p, i).applyMatrix4(m);
      world.copy(local).add(bindPos);
      nrm.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize();
      this.pos.push(world.x, world.y, world.z);
      this.nor.push(nrm.x, nrm.y, nrm.z);
      this.uv.push(u ? u.getX(i) * 4 : 0, u ? u.getY(i) * 4 : 0);
      const pv = o.perVertex?.(i, world, local) || {};
      const c = pv.color ?? (typeof o.color === 'function' ? o.color(world, local) : o.color);
      this.col.push(c.r, c.g, c.b);
      this.surf.push(pv.surface ?? (typeof o.surface === 'function' ? o.surface(world, local) : o.surface));
      let w: Weights = pv.weights ?? (o.weights ? o.weights(local, world) : [[o.bone, 1]]);
      w = w.filter(([, v]) => v > 0.0001).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = w.reduce((s, [, v]) => s + v, 0) || 1;
      for (let k = 0; k < 4; k++) {
        this.si.push(w[k] ? this.rig.index[w[k][0]] : 0);
        this.sw.push(w[k] ? w[k][1] / total : 0);
      }
    }
    if (g.index) {
      const ia = g.index.array;
      for (let i = 0; i < ia.length; i++) this.idx.push(base + ia[i]);
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
    this.vcount += p.count;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('surface', new THREE.Float32BufferAttribute(this.surf, 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.vcount > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Membro arredondado ao longo de -Y (do osso até `len`), com perfil de raios. */
export function limb(len: number, radii: [number, number][], segments = 14, depthScale = 1): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.0001, 0.02)];
  for (const [t, r] of radii) pts.push(new THREE.Vector2(r, -t * len));
  const last = radii[radii.length - 1];
  pts.push(new THREE.Vector2(last[1] * 0.6, -len - last[1] * 0.35), new THREE.Vector2(0.0001, -len - last[1] * 0.5));
  // LatheGeometry gera normais para fora quando o perfil sobe em Y
  pts.reverse();
  const g = new THREE.LatheGeometry(pts, segments);
  g.scale(1, 1, depthScale);
  g.computeVertexNormals();
  return g;
}

/** Pesos para membros: mistura com o osso pai no topo (articulações suaves). */
export function limbWeights(bone: BoneName, parent: BoneName, len: number, blend = 0.22, parentMax = 0.5) {
  return (l: THREE.Vector3): Weights => {
    const t = -l.y / len;
    const wp = t < blend ? parentMax * (1 - Math.max(0, t) / blend) : 0;
    return [[bone, 1 - wp], [parent, wp]];
  };
}

export const tmpColor = (hex: string | THREE.Color) => (hex instanceof THREE.Color ? hex.clone() : new THREE.Color(hex));
