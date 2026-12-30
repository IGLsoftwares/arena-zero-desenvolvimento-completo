import * as THREE from 'three';

/**
 * Esqueleto padrão do ARENA ZERO. Os nomes seguem uma convenção estável para que modelos GLB
 * riggados externamente possam ser mapeados para o mesmo sistema de animação.
 * Pose de bind: personagem de pé, olhando para +Z, braços pendendo ao longo de -Y.
 */
export const BONES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head',
  'shoulderL', 'upperArmL', 'forearmL', 'handL',
  'shoulderR', 'upperArmR', 'forearmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
  'hair0', 'hair1', 'hair2', 'hair3',
  'twinL0', 'twinL1', 'twinL2', 'twinR0', 'twinR1', 'twinR2',
  'cape0', 'cape1', 'cape2', 'cape3',
  'scarf0', 'scarf1', 'scarf2',
] as const;
export type BoneName = (typeof BONES)[number];

export interface Proportions {
  hipsY: number;
  spine: number;
  chest: number;
  neck: number;
  headPivot: number;
  shoulderX: number;
  shoulderY: number;
  upperArm: number;
  forearm: number;
  hand: number;
  hipX: number;
  thigh: number;
  shin: number;
  headR: number;
}

export function proportions(body: 'masc' | 'fem' | 'neutro', build: number, headSize: number): Proportions {
  const fem = body === 'fem' ? 1 : body === 'neutro' ? 0.5 : 0;
  return {
    hipsY: 0.96,
    spine: 0.11,
    chest: 0.17,
    neck: 0.2,
    headPivot: 0.085,
    shoulderX: 0.055 + (1 - fem) * 0.012 + build * 0.012,
    shoulderY: 0.15,
    upperArm: 0.28,
    forearm: 0.25,
    hand: 0.16,
    hipX: 0.088 + fem * 0.008 + build * 0.01,
    thigh: 0.42,
    shin: 0.41,
    headR: 0.134 * headSize * (1 + fem * 0.03),
  };
}

export interface Rig {
  root: THREE.Bone;
  bones: Record<BoneName, THREE.Bone>;
  list: THREE.Bone[];
  index: Record<BoneName, number>;
  skeleton: THREE.Skeleton;
  /** posição de bind (mundo) de cada osso */
  bind: Record<BoneName, THREE.Vector3>;
  p: Proportions;
}

export function buildRig(p: Proportions): Rig {
  const bones = {} as Record<BoneName, THREE.Bone>;
  const index = {} as Record<BoneName, number>;
  const list: THREE.Bone[] = [];
  const mk = (n: BoneName, parent: BoneName | null, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = n;
    b.position.set(x, y, z);
    bones[n] = b;
    index[n] = list.length;
    list.push(b);
    if (parent) bones[parent].add(b);
  };
  mk('root', null, 0, 0, 0);
  mk('hips', 'root', 0, p.hipsY, 0);
  mk('spine', 'hips', 0, p.spine, 0);
  mk('chest', 'spine', 0, p.chest, 0);
  mk('neck', 'chest', 0, p.neck, -0.005);
  mk('head', 'neck', 0, p.headPivot, 0.008);
  for (const [s, sx] of [['L', 1], ['R', -1]] as const) {
    mk(`shoulder${s}`, 'chest', sx * p.shoulderX, p.shoulderY, -0.01);
    mk(`upperArm${s}`, `shoulder${s}`, sx * 0.12, -0.01, 0);
    mk(`forearm${s}`, `upperArm${s}`, 0, -p.upperArm, 0);
    mk(`hand${s}`, `forearm${s}`, 0, -p.forearm, 0);
    mk(`thigh${s}`, 'hips', sx * p.hipX, -0.055, 0);
    mk(`shin${s}`, `thigh${s}`, 0, -p.thigh, 0);
    mk(`foot${s}`, `shin${s}`, 0, -p.shin, 0);
  }
  // cadeias secundárias (física de mola)
  mk('hair0', 'head', 0, p.headR * 1.25, -p.headR * 0.95);
  mk('hair1', 'hair0', 0, -0.13, -0.02);
  mk('hair2', 'hair1', 0, -0.14, 0);
  mk('hair3', 'hair2', 0, -0.14, 0);
  for (const [s, sx] of [['L', 1], ['R', -1]] as const) {
    mk(`twin${s}0`, 'head', sx * p.headR * 1.05, p.headR * 1.3, -p.headR * 0.4);
    mk(`twin${s}1`, `twin${s}0`, sx * 0.03, -0.15, 0);
    mk(`twin${s}2`, `twin${s}1`, 0, -0.16, 0);
  }
  mk('cape0', 'chest', 0, p.shoulderY + 0.02, -0.12);
  mk('cape1', 'cape0', 0, -0.25, -0.02);
  mk('cape2', 'cape1', 0, -0.27, 0);
  mk('cape3', 'cape2', 0, -0.27, 0);
  mk('scarf0', 'neck', 0.04, 0.05, -0.08);
  mk('scarf1', 'scarf0', 0.02, -0.14, -0.04);
  mk('scarf2', 'scarf1', 0, -0.16, 0);

  const root = bones.root;
  root.updateMatrixWorld(true);
  const bind = {} as Record<BoneName, THREE.Vector3>;
  for (const b of list) bind[b.name as BoneName] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
  const skeleton = new THREE.Skeleton(list);
  return { root, bones, list, index, skeleton, bind, p };
}

export const CHAINS: { name: string; bones: BoneName[]; stiffness: number; drag: number; gravity: number }[] = [
  { name: 'hair', bones: ['hair0', 'hair1', 'hair2', 'hair3'], stiffness: 0.12, drag: 0.86, gravity: 1 },
  { name: 'twinL', bones: ['twinL0', 'twinL1', 'twinL2'], stiffness: 0.1, drag: 0.85, gravity: 1 },
  { name: 'twinR', bones: ['twinR0', 'twinR1', 'twinR2'], stiffness: 0.1, drag: 0.85, gravity: 1 },
  { name: 'cape', bones: ['cape0', 'cape1', 'cape2', 'cape3'], stiffness: 0.16, drag: 0.82, gravity: 1.2 },
  { name: 'scarf', bones: ['scarf0', 'scarf1', 'scarf2'], stiffness: 0.08, drag: 0.88, gravity: 0.8 },
];
