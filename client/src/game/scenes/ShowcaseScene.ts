import * as THREE from 'three';
import type { AppearanceConfig, ClassId } from '@arena-zero/shared';
import { createFighterModel, type FighterModel } from '../characters/ModelLibrary';
import { clipFor, compile, ease, lerpPose, POSE_LEN, scenePose, stanceFor, type Pose } from '../animations/poses';
import type { Engine, GameScene } from '../engine/Engine';
import { defaultGrading, type Grading } from '../engine/PostProcessing';
import { TEX } from '../engine/ProceduralTextures';
import { makeFloor } from '../arenas/Arena';
import { ambientParticles, createSky, lightBeam } from '../arenas/procedural';
import type { PlanarReflector } from '../engine/PlanarReflector';

export interface ShowcaseEntry { appearance: AppearanceConfig; classId: ClassId; anims?: string[]; victory?: string; intro?: string; /** GLB opcional do personagem do elenco */ modelUrl?: string; /** estilo de luta (postura própria) */ style?: string }

class Showcase {
  model: FighterModel;
  private stance: Pose;
  private pose: Pose = new Float32Array(POSE_LEN);
  private actions: { wind: Pose; strike: Pose }[];
  private t = 0;
  private current = -1;
  private next = 2.5;

  constructor(e: ShowcaseEntry, fabric: THREE.Texture | null, shadows: boolean) {
    this.model = createFighterModel(e.appearance, e.classId, { outlines: true, fabric, shadows }, e.modelUrl);
    this.stance = compile(stanceFor(e.classId, e.style));
    const anims = e.anims?.length ? e.anims : ['heavyPunch'];
    this.actions = anims.map((a) => { const c = clipFor(a, e.classId); const st = Array.isArray(c.strike) ? c.strike[0] : c.strike; return { wind: compile(c.wind), strike: compile(st) }; });
    if (e.victory) { const [a, b] = scenePose(e.victory, e.classId); this.actions.push({ wind: compile(a), strike: compile(b) }); }
    this.pose.set(this.stance);
  }

  update(dt: number, time: number): void {
    this.t += dt;
    const p = this.pose;
    p.set(this.stance);
    // ciclo: guarda -> golpe de demonstração -> guarda
    if (this.t > this.next) { this.current = (this.current + 1) % this.actions.length; this.t = 0; this.next = 2.2 + Math.random(); }
    if (this.current >= 0 && this.t < 1.1) {
      const a = this.actions[this.current];
      const k = this.t;
      if (k < 0.25) lerpPose(this.stance, a.wind, ease.out(k / 0.25), p);
      else if (k < 0.35) lerpPose(a.wind, a.strike, ease.out((k - 0.25) / 0.1), p);
      else if (k < 0.75) p.set(a.strike);
      else lerpPose(a.strike, this.stance, ease.inOut((k - 0.75) / 0.35), p);
    }
    p[3 * 2] += Math.sin(time * 2.1) * 0.02;
    p[POSE_LEN - 2] += Math.sin(time * 2.1) * 0.006;
    this.model.applyPose(p);
    this.model.update(dt, time, 0.2);
  }

  dispose(): void { this.model.dispose(); }
}

/**
 * Palco de vitrine (menu, seleção, criador, galeria): piso reflexivo PBR, feixes volumétricos,
 * partículas e órbita da câmera por arraste.
 */
export class ShowcaseScene implements GameScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 600);
  grading: Grading;
  reflector?: PlanarReflector;
  private time = { value: 0 };
  private items: Showcase[] = [];
  private fabric: THREE.Texture | null;
  private yaw = 0;
  private yawTarget = 0;
  private dragging = false;
  private lastX = 0;
  private ring: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private detach: (() => void)[] = [];
  autoRotate = true;
  /** layout: 'center' (1 personagem), 'versus' (2 lados), 'menu' (à direita), 'select' (à direita, girável) */
  layout: 'center' | 'versus' | 'menu' | 'select' = 'center';
  zoom = 1;

  constructor(private engine: Engine, accent = '#ff2e4d') {
    const t = this.time;
    const sky = createSky({ top: '#030308', horizon: '#160a1e', bottom: '#030306', sunDir: new THREE.Vector3(0.3, 0.2, -1), sunColor: '#ff2e4d', sunSize: 0.002, sunIntensity: 0.3, stars: 0.6, clouds: 0.25, cloudColor: '#2a1030' }, t);
    this.scene.add(sky);
    const set = engine.textures.get(TEX.OBSIDIAN, ['#0d0c12', '#181520', accent], 3);
    const { floor, reflector } = makeFloor({ renderer: engine.renderer, textures: engine.textures, quality: engine.quality, time: t }, set, { w: 60, d: 40, repeat: 6, reflect: 0.9, emissive: true, emissiveColor: '#552233' });
    this.scene.add(floor);
    this.reflector = reflector;
    this.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(3), toneMapped: false, transparent: true, opacity: 0.85 });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.0, 96), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.01;
    this.scene.add(this.ring);
    const key = new THREE.DirectionalLight('#fff2ea', 1.7);
    key.position.set(3, 7, 6);
    key.castShadow = engine.quality.shadows;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -1;
    key.shadow.bias = -0.0004;
    this.scene.add(key, new THREE.HemisphereLight('#5a6aa0', '#140a10', 0.55));
    const rimA = new THREE.PointLight(accent, 22, 12, 2); rimA.position.set(-2.5, 2.5, -2);
    const rimB = new THREE.PointLight('#38e1ff', 16, 12, 2); rimB.position.set(2.5, 2.2, -2);
    this.scene.add(rimA, rimB);
    for (let i = 0; i < 4; i++) {
      const x = -6 + i * 4;
      this.scene.add(lightBeam({ from: new THREE.Vector3(x, 12, -6), to: new THREE.Vector3(x * 0.3, 0, 0), r0: 0.3, r1: 2.2, color: i % 2 ? '#ff6a8a' : '#8fd8ff', intensity: 0.1 }, t));
    }
    this.scene.add(ambientParticles('embers', 260, new THREE.Box3(new THREE.Vector3(-6, 0, -5), new THREE.Vector3(6, 5, 3)), accent, t));
    this.scene.fog = new THREE.FogExp2('#07040a', 0.03);
    this.scene.background = new THREE.Color('#030306');
    this.grading = { ...defaultGrading(), exposure: 0.92, contrast: 1.1, saturation: 1.1, vignette: 0.5, bloomStrength: 0.6, bloomThreshold: 1.15 };
    this.fabric = engine.textures.get(TEX.FABRIC, ['#ffffff', '#ffffff', '#ffffff'], 1, 512).normalMap;
    this.camera.position.set(0, 1.3, 4.6);

    const c = engine.canvas;
    const down = (e: PointerEvent) => { this.dragging = true; this.lastX = e.clientX; };
    const move = (e: PointerEvent) => { if (!this.dragging) return; this.yawTarget += (e.clientX - this.lastX) * 0.01; this.lastX = e.clientX; this.autoRotate = false; };
    const up = () => { this.dragging = false; };
    const wheel = (e: WheelEvent) => { this.zoom = THREE.MathUtils.clamp(this.zoom + e.deltaY * 0.001, 0.6, 1.6); };
    c.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    c.addEventListener('wheel', wheel, { passive: true });
    this.detach.push(() => { c.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); c.removeEventListener('wheel', wheel); });
  }

  setAccent(color: string): void { this.ringMat.color.set(color).multiplyScalar(3); }

  setEntries(entries: ShowcaseEntry[]): void {
    for (const it of this.items) { this.scene.remove(it.model.group); it.dispose(); }
    this.items = entries.map((e) => new Showcase(e, this.fabric, this.engine.quality.shadows));
    for (const it of this.items) this.scene.add(it.model.group);
    this.place();
  }

  private place(): void {
    this.items.forEach((it, i) => {
      const g = it.model.group;
      if (this.layout === 'versus' && this.items.length === 2) {
        g.position.set(i === 0 ? -1.1 : 1.1, 0, 0);
        it.model.setFacing(i === 0 ? 1 : -1, 0.9);
      } else {
        g.position.set(0, 0, 0);
        it.model.setFacing(1, 1.25);
      }
    });
    this.ring.visible = this.layout !== 'versus';
  }

  setLayout(l: ShowcaseScene['layout']): void { this.layout = l; this.place(); }

  update(dt: number, t: number): void {
    this.time.value = t;
    if (this.autoRotate) this.yawTarget += dt * 0.25;
    this.yaw += (this.yawTarget - this.yaw) * Math.min(1, dt * 6);
    const r = (this.layout === 'versus' ? 5.6 : 4.2) * this.zoom;
    if (this.layout === 'versus') {
      this.camera.position.set(Math.sin(this.yaw * 0.15) * 0.8, 1.35, r);
      this.camera.lookAt(0, 1.0, 0);
    } else {
      const a = this.layout === 'menu' ? Math.sin(t * 0.12) * 0.5 : this.yaw;
      const lookX = this.layout === 'menu' ? -0.9 : this.layout === 'select' ? -1.05 : 0;
      this.camera.position.set(Math.sin(a) * r + lookX, 1.3, Math.cos(a) * r);
      this.camera.lookAt(lookX, 1.0, 0);
    }
    this.ring.scale.setScalar(1 + Math.sin(t * 2) * 0.03);
    for (const it of this.items) it.update(dt, t);
  }

  dispose(): void {
    this.detach.forEach((d) => d());
    for (const it of this.items) it.dispose();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    this.reflector?.dispose();
  }
}
