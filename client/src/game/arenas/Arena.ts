import * as THREE from 'three';
import { PlanarReflector } from '../engine/PlanarReflector';
import type { Grading, SunShafts } from '../engine/PostProcessing';
import { repeatUV, type PBRSet, type TextureFactory } from '../engine/ProceduralTextures';
import type { QualityPreset } from '../engine/Quality';
import { applyDensity } from './procedural';

export interface ArenaContext {
  renderer: THREE.WebGLRenderer;
  textures: TextureFactory;
  quality: QualityPreset;
  time: { value: number };
}

export interface ArenaBuild {
  root: THREE.Group;
  floor: THREE.Mesh;
  reflector: PlanarReflector | null;
  sun?: SunShafts;
  grading: Partial<Grading>;
  env: THREE.Texture | null;
  background: THREE.Color;
  fog: THREE.Fog | THREE.FogExp2 | null;
  keyLight: THREE.DirectionalLight;
  /** cor de destaque (usada na interface e na iluminação de impacto) */
  accent: string;
  update(dt: number, t: number): void;
  onQuality(q: QualityPreset): void;
  /** reação do cenário a golpes fortes (ex.: plateia) */
  hype?(v: number): void;
  dispose(): void;
}

export type ArenaFactory = (ctx: ArenaContext) => ArenaBuild;

export function makeFloor(ctx: ArenaContext, set: PBRSet, o: { w: number; d: number; repeat: number; reflect: number; emissive?: boolean; emissiveColor?: THREE.ColorRepresentation; envIntensity?: number; normalScale?: number }): { floor: THREE.Mesh; reflector: PlanarReflector } {
  const geo = repeatUV(new THREE.PlaneGeometry(o.w, o.d, 1, 1), o.repeat, o.repeat * (o.d / o.w));
  const mat = new THREE.MeshStandardMaterial({ envMapIntensity: o.envIntensity ?? 1 });
  ctx.textures.apply(mat, set, { emissive: o.emissive, emissiveColor: o.emissiveColor, normalScale: o.normalScale ?? 1 });
  const floor = new THREE.Mesh(geo, mat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.userData.reflStrength = o.reflect;
  const reflector = new PlanarReflector(floor, ctx.quality.reflectionScale || 0.3);
  reflector.patch(mat);
  return { floor, reflector };
}

export function makeKeyLight(color: THREE.ColorRepresentation, intensity: number, dir: THREE.Vector3, q: QualityPreset): THREE.DirectionalLight {
  const l = new THREE.DirectionalLight(color, intensity);
  l.position.copy(dir.clone().normalize().multiplyScalar(30));
  l.target.position.set(0, 0, 0);
  l.castShadow = q.shadows;
  l.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
  const c = l.shadow.camera;
  c.left = -12; c.right = 12; c.top = 9; c.bottom = -4; c.near = 5; c.far = 70;
  l.shadow.bias = -0.0004;
  l.shadow.normalBias = 0.025;
  l.shadow.radius = 3;
  return l;
}

export function makeEnv(renderer: THREE.WebGLRenderer, ...objects: THREE.Object3D[]): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene();
  for (const o of objects) s.add(o.clone());
  const tex = pmrem.fromScene(s, 0.03, 0.1, 500).texture;
  pmrem.dispose();
  return tex;
}

/** Luzes de contorno coloridas atrás da área de luta (visual anime). */
export function rimLights(a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, intensity = 40): THREE.Group {
  const g = new THREE.Group();
  const l1 = new THREE.PointLight(a, intensity, 18, 2);
  l1.position.set(-6, 3.5, -4.5);
  const l2 = new THREE.PointLight(b, intensity, 18, 2);
  l2.position.set(6, 3.5, -4.5);
  g.add(l1, l2);
  return g;
}

export function baseQualityHandler(root: THREE.Object3D, key: THREE.DirectionalLight, reflector: PlanarReflector | null) {
  return (q: QualityPreset) => {
    applyDensity(root, q.instances);
    key.castShadow = q.shadows;
    if (reflector) reflector.scale = q.reflectionScale || 0.3;
    root.traverse((o) => {
      if (o.userData.volumetric) o.visible = q.volumetric;
      const amb = o.userData.ambient as { max: number } | undefined;
      if (amb) ((o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount = Math.floor(amb.max * Math.min(1, q.particles / 1.4));
    });
  };
}

export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mt of mats) mt.dispose();
  });
}
