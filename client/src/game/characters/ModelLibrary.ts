import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AppearanceConfig, ClassId } from '@arena-zero/shared';
import type { WeaponBuild } from './equipment';
import type { RimUniforms } from '../engine/materials';
import type { Pose } from '../animations/poses';
import type { Expression } from './face';
import type { BoneName } from './skeleton';
import { CharacterModel, type ModelOptions } from './CharacterModel';
import { GlbCharacterModel } from './GlbCharacterModel';

/**
 * Contrato comum entre o modelo procedural e um modelo GLB importado.
 * Tudo o que a luta, a vitrine e os efeitos usam de um personagem passa por aqui.
 */
export interface FighterModel {
  readonly group: THREE.Group;
  readonly weapons: WeaponBuild[];
  readonly rim: RimUniforms;
  readonly kind: 'procedural' | 'glb';
  applyPose(p: Pose): void;
  setFacing(f: number, toCamera?: number): void;
  setExpression(e: Expression): void;
  setHitFlash(v: number): void;
  boneWorld(name: BoneName, out?: THREE.Vector3): THREE.Vector3;
  update(dt: number, time: number, glow?: number): void;
  /** qualidade gráfica mudou */
  setShadows(on: boolean): void;
  setOutlinesVisible(v: boolean): void;
  dispose(): void;
}

const loader = new GLTFLoader();
const pending = new Map<string, Promise<GLTF | null>>();
const loaded = new Map<string, GLTF>();
const failures = new Map<string, string>();

/**
 * Carrega (uma vez) um arquivo GLB. Falhas não derrubam o jogo: o personagem
 * continua com o modelo procedural e o motivo fica em `modelFailure(url)`.
 */
export function preloadModel(url: string, timeoutMs = 20000): Promise<GLTF | null> {
  const cur = pending.get(url);
  if (cur) return cur;
  const p = new Promise<GLTF | null>((resolve) => {
    const timer = setTimeout(() => { failures.set(url, 'tempo esgotado'); resolve(null); }, timeoutMs);
    loader.load(
      url,
      (gltf) => { clearTimeout(timer); loaded.set(url, gltf); resolve(gltf); },
      undefined,
      (err) => {
        clearTimeout(timer);
        const msg = err instanceof Error ? err.message : String(err);
        failures.set(url, msg);
        console.warn(`[modelo] não foi possível carregar ${url}: ${msg}. Usando o modelo procedural.`);
        resolve(null);
      },
    );
  });
  pending.set(url, p);
  return p;
}

export function loadedModel(url: string): GLTF | undefined { return loaded.get(url); }
export function modelFailure(url: string): string | undefined { return failures.get(url); }

/**
 * Cria o modelo de um lutador: o GLB quando `modelUrl` já foi carregado e é compatível,
 * senão o modelo procedural (que sempre existe).
 */
export function createFighterModel(appearance: AppearanceConfig, classId: ClassId, opts: ModelOptions, modelUrl?: string): FighterModel {
  const gltf = modelUrl ? loaded.get(modelUrl) : undefined;
  if (modelUrl && gltf) {
    try {
      return new GlbCharacterModel(gltf, appearance, classId, opts);
    } catch (e) {
      const msg = (e as Error).message;
      failures.set(modelUrl, msg);
      console.warn(`[modelo] ${modelUrl} incompatível: ${msg}. Usando o modelo procedural.`);
    }
  }
  return new CharacterModel(appearance, classId, opts);
}
