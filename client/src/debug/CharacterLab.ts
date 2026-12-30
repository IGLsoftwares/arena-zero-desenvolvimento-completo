import * as THREE from 'three';
import { ROSTER, buildFighterDef } from '@arena-zero/shared';
import { Engine, type GameScene } from '../game/engine/Engine';
import { defaultGrading } from '../game/engine/PostProcessing';
import { TEX } from '../game/engine/ProceduralTextures';
import { createFighterModel, type FighterModel } from '../game/characters/ModelLibrary';
import { compile, clipFor, STANCES, statePose, type Pose } from '../game/animations/poses';
import { ARENA_FACTORIES } from '../game/arenas';

/** Laboratório visual para validar personagens, poses e arenas (somente desenvolvimento). */
/**
 * Laboratório visual (desenvolvimento). `?debug=poses&char=tora&glb=/models/tora.glb` mostra um GLB
 * importado em todas as poses do personagem, para conferir o retarget antes de publicar.
 */
export function startLab(canvas: HTMLCanvasElement, mode: string, glbUrl: string | null = null): void {
  const engine = new Engine(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
  const time = { value: 0 };
  const params = new URLSearchParams(location.search);
  const arenaId = params.get('arena') ?? (mode === 'arena' ? 'neo-kyoto' : 'studio');
  const studio = arenaId === 'studio';
  const arena = ARENA_FACTORIES[studio ? 'nucleo' : arenaId]({ renderer: engine.renderer, textures: engine.textures, quality: engine.quality, time });
  if (studio) {
    scene.background = new THREE.Color('#3a3f4a');
    scene.add(new THREE.HemisphereLight('#ffffff', '#555566', 1.4));
    const key = new THREE.DirectionalLight('#ffffff', 2.5);
    key.position.set(3, 6, 8);
    key.castShadow = true;
    scene.add(key);
    const floorM = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#6a6f7a', roughness: 0.8 }));
    floorM.rotation.x = -Math.PI / 2;
    floorM.receiveShadow = true;
    scene.add(floorM);
    scene.environment = arena.env;
  } else {
    scene.add(arena.root);
    scene.environment = arena.env;
    scene.background = arena.background;
    scene.fog = mode === 'arena' ? arena.fog : null;
  }
  const fabric = engine.textures.get(TEX.FABRIC, ['#ffffff', '#ffffff', '#ffffff'], 1, 512).normalMap;
  const models: { m: FighterModel; pose: Pose }[] = [];
  if (mode === 'chars') {
    ROSTER.forEach((r, i) => {
      const m = createFighterModel(r.appearance, r.classId, { outlines: true, fabric, shadows: true }, glbUrl ?? undefined);
      m.group.position.set((i - (ROSTER.length - 1) / 2) * 1.25, 0, 0);
      m.setFacing(1, 1.45);
      const pose = compile(STANCES[r.classId]);
      m.applyPose(pose);
      scene.add(m.group);
      models.push({ m, pose });
    });
    const focus = params.get('focus');
    if (focus !== null) {
      const fx = (Number(focus) - (ROSTER.length - 1) / 2) * 1.25;
      camera.position.set(fx, 1.35, 2.6);
      camera.lookAt(fx, 1.05, 0);
    } else {
      camera.position.set(0, 1.2, 8.6);
      camera.lookAt(0, 0.95, 0);
    }
  } else if (mode === 'poses') {
    const id = params.get('char') ?? 'tora';
    const r = ROSTER.find((x) => x.id === id)!;
    const def = buildFighterDef({ kind: 'roster', id });
    const anims = params.get('anims')?.split(',') ?? [...new Set(Object.values(def.moves).map((m) => m.anim))];
    const list: { name: string; pose: Pose }[] = [{ name: 'stance', pose: compile(STANCES[r.classId]) }];
    for (const k of ['crouch', 'block', 'jumpUp', 'hitHigh', 'lying', 'dodgeSide']) list.push({ name: k, pose: compile(statePose(k, r.classId)) });
    for (const a of anims) { const c = clipFor(a, r.classId); list.push({ name: a, pose: compile(Array.isArray(c.strike) ? c.strike[0] : c.strike) }); }
    const cols = 7;
    list.forEach((it, i) => {
      const m = createFighterModel(r.appearance, r.classId, { outlines: true, fabric, shadows: true }, glbUrl ?? undefined);
      m.group.position.set((i % cols - (cols - 1) / 2) * 1.6, 0, -Math.floor(i / cols) * 2.6);
      m.setFacing(1, Number(params.get('yaw') ?? 0.9));
      m.applyPose(it.pose);
      scene.add(m.group);
      models.push({ m, pose: it.pose });
    });
    (window as unknown as { poseNames: string[] }).poseNames = list.map((l) => l.name);
    camera.position.set(0, 4.2, 14);
    camera.lookAt(0, 0.6, -2.6);
  } else {
    camera.position.set(0, 1.6, 8.5);
    camera.lookAt(0, 1.1, 0);
  }
  const gs: GameScene = {
    scene, camera, grading: studio ? defaultGrading() : { ...defaultGrading(), ...arena.grading }, reflector: studio ? undefined : arena.reflector ?? undefined, sun: studio ? undefined : arena.sun,
    update(dt, t) { time.value = t; arena.update(dt, t); for (const { m } of models) m.update(dt, t); },
    onQuality: (q) => arena.onQuality(q),
    dispose() {},
  };
  engine.setScene(gs);
  engine.start();
  (window as unknown as { labReady: boolean }).labReady = true;
  (window as unknown as { __lab: unknown }).__lab = { gs, scene, engine, arena };
  engine.onStats((s) => { (window as unknown as { labStats: unknown }).labStats = s; });
}
