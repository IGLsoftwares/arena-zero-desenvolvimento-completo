import * as THREE from 'three';
import { TEX } from '../engine/ProceduralTextures';
import { LAYER_DETAIL } from '../engine/PlanarReflector';
import { baseQualityHandler, disposeTree, makeEnv, makeFloor, makeKeyLight, rimLights, type ArenaFactory } from './Arena';
import { ambientParticles, createSky, scatter, swayPatch } from './procedural';
import { crystal, rock } from './props';

export const vazio: ArenaFactory = (ctx) => {
  const root = new THREE.Group();
  const t = ctx.time;
  const q = ctx.quality;
  const holeDir = new THREE.Vector3(0.1, 0.28, -1).normalize();

  const sky = createSky({
    top: '#05030c', horizon: '#1b0d33', bottom: '#020104', sunDir: holeDir, sunColor: '#b48aff', sunSize: 0.002, sunIntensity: 0.4,
    stars: 1.0, clouds: 0.35, cloudColor: '#2a1650', hole: true,
  }, t);
  root.add(sky);

  const obs = ctx.textures.get(TEX.OBSIDIAN, ['#0c0a14', '#1c1430', '#9a6cff'], 6);
  const { floor, reflector } = makeFloor(ctx, obs, { w: 38, d: 16, repeat: 3.5, reflect: 0.9, emissive: true, emissiveColor: '#ffffff', envIntensity: 1 });
  root.add(floor);

  // borda rochosa da plataforma
  const rimMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(rimMat, ctx.textures.get(TEX.ROCK, ['#2a2238', '#120e1a', '#000000'], 4));
  const edge = scatter(rock(4), rimMat, { max: 90, seed: 2, minDist: 1.1, scale: [0.8, 1.9], y: (_x, _z, r) => -0.6 - r() * 0.5,
    sample: (r) => {
      const side = Math.floor(r() * 3);
      if (side === 0) return { x: (r() - 0.5) * 38, z: -8.2 - r() * 0.8 };
      const sx = side === 1 ? -1 : 1;
      return { x: sx * (19 + r() * 1), z: (r() - 0.5) * 16 };
    } });
  edge.userData.fixedCount = true;
  edge.castShadow = true;
  root.add(edge);
  const under = new THREE.Mesh(new THREE.ConeGeometry(16, 22, 9, 1), rimMat);
  under.rotation.x = Math.PI;
  under.scale.set(1.25, 1, 0.55);
  under.position.set(0, -11.2, 0);
  root.add(under);

  // ilhas flutuantes
  const islandMat = rimMat.clone();
  swayPatch(islandMat, t, { amp: 0.6, speed: 0.4, mode: 'bob' });
  const islands = scatter(rock(11, 3), islandMat, { max: 40, seed: 5, minDist: 10, scale: [2, 9], stretch: [1, 0.55, 1], y: (_x, _z, r) => -12 + r() * 40,
    sample: (r) => { const x = (r() - 0.5) * 220; const z = -22 - r() * 120; return { x, z }; } });
  islands.layers.set(LAYER_DETAIL);
  root.add(islands);

  // cristais do vazio
  const crysMat = new THREE.MeshStandardMaterial({ color: '#8a5cff', emissive: '#8a5cff', emissiveIntensity: 2.6, roughness: 0.1, transparent: true, opacity: 0.9 });
  root.add(scatter(crystal(8), crysMat, { max: 26, seed: 7, minDist: 2.5, scale: [0.6, 1.8],
    sample: (r) => { const x = (r() - 0.5) * 36; const z = -6.6 - r() * 1.4; return { x, z }; } }));
  const spinMat = new THREE.MeshStandardMaterial({ color: '#c4a8ff', emissive: '#a07aff', emissiveIntensity: 3, roughness: 0.1 });
  swayPatch(spinMat, t, { amp: 0, speed: 0.6, mode: 'spin' });
  const shards = scatter(new THREE.OctahedronGeometry(0.5, 0), spinMat, { max: 60, seed: 9, scale: [0.3, 1.2], y: (_x, _z, r) => 3 + r() * 10,
    sample: (r) => ({ x: (r() - 0.5) * 50, z: -10 - r() * 30 }) });
  root.add(shards);

  root.add(ambientParticles('stream', 1600, new THREE.Box3(new THREE.Vector3(-40, -6, -60), new THREE.Vector3(40, 18, 0)), '#b48aff', t, 1.4));
  root.add(ambientParticles('embers', 500, new THREE.Box3(new THREE.Vector3(-16, -1, -8), new THREE.Vector3(16, 8, 4)), '#c48aff', t));

  const key = makeKeyLight('#c4b0ff', 2.0, new THREE.Vector3(-0.4, 1.3, 0.7), q);
  root.add(key, key.target);
  root.add(new THREE.HemisphereLight('#5a3a9a', '#05030a', 0.6));
  root.add(rimLights('#8a5cff', '#ff4ad8', 70));
  const pulse = new THREE.PointLight('#8a5cff', 40, 20, 2);
  pulse.position.set(0, 1, -6);
  root.add(pulse);

  const env = makeEnv(ctx.renderer, sky);
  return {
    root, floor, reflector, env, keyLight: key, accent: '#8a5cff',
    background: new THREE.Color('#030208'),
    fog: new THREE.FogExp2('#0a0616', 0.0085),
    sun: { position: holeDir.clone().multiplyScalar(300), color: new THREE.Color('#c49aff'), strength: 0.8 },
    grading: { temperature: -0.22, tint: 0.25, contrast: 1.14, saturation: 1.1, lift: new THREE.Vector3(0.03, 0.0, 0.06), exposure: 1.0, bloomStrength: 0.8, bloomThreshold: 1.2, vignette: 0.48 },
    update(_dt, time) { pulse.intensity = 34 + Math.sin(time * 1.7) * 10; },
    onQuality: baseQualityHandler(root, key, reflector),
    dispose() { disposeTree(root); reflector.dispose(); env.dispose(); },
  };
};
