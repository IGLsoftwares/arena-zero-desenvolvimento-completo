import * as THREE from 'three';
import { TEX, repeatUV } from '../engine/ProceduralTextures';
import { LAYER_DETAIL } from '../engine/PlanarReflector';
import { baseQualityHandler, disposeTree, makeEnv, makeFloor, makeKeyLight, rimLights, type ArenaFactory } from './Arena';
import { ambientParticles, createSky, scatter, swayPatch } from './procedural';
import { arch, crystal, pillar, rock } from './props';

export const ruinas: ArenaFactory = (ctx) => {
  const root = new THREE.Group();
  const t = ctx.time;
  const q = ctx.quality;
  const sunDir = new THREE.Vector3(-0.45, 0.16, -1).normalize();

  const sky = createSky({
    top: '#191338', horizon: '#ff8a4a', bottom: '#2a1a24', sunDir, sunColor: '#ffcf8a', sunSize: 0.01, sunIntensity: 1.5,
    stars: 0.5, clouds: 0.45, cloudColor: '#ff9a7a', planet: true,
  }, t);
  root.add(sky);

  const sand = ctx.textures.get(TEX.SANDSTONE, ['#a7814f', '#d1ab74', '#6a4a2a'], 5);
  const { floor, reflector } = makeFloor(ctx, sand, { w: 60, d: 34, repeat: 6, reflect: 0.12 });
  root.add(floor);

  // anel de inscrição astral emissivo no chão
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd36b').multiplyScalar(2.4), toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [a, b] of [[6.1, 6.25], [6.5, 6.55], [3.2, 3.26]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(a, b, 128), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005; ring.scale.set(1, 0.4, 1);
    root.add(ring);
  }

  const stone = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(stone, ctx.textures.get(TEX.SANDSTONE, ['#c4a27a', '#e0c49a', '#7a5a3a'], 11));
  const brokenCols = scatter(repeatUV(pillar(0.6, 8, 12, true, 7), 2, 3), stone, { max: 26, seed: 6, minDist: 4.5, castShadow: true, scale: [0.7, 1.3], tilt: 0.12,
    sample: (r) => { const x = (r() - 0.5) * 70; const z = -9 - r() * 40; return Math.abs(x) < 6 && z > -14 ? null : { x, z }; } });
  root.add(brokenCols);
  for (const [x, z, ry] of [[-11, -12, 0.3], [12, -15, -0.2], [0, -26, 0]] as const) {
    const a = new THREE.Mesh(repeatUV(arch(4, 6, 1.4), 0.25, 0.25), stone);
    a.position.set(x, 0, z); a.rotation.y = ry; a.castShadow = true;
    root.add(a);
  }

  // rochas flutuantes (flutuação na GPU) com cristais
  const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(rockMat, ctx.textures.get(TEX.ROCK, ['#8a6a4a', '#4a3a2a', '#000000'], 8));
  swayPatch(rockMat, t, { amp: 0.35, speed: 0.7, mode: 'bob' });
  const floaters = scatter(rock(9), rockMat, { max: 46, seed: 12, minDist: 6, scale: [0.8, 4.5], y: (_x, _z, r) => 6 + r() * 26,
    sample: (r) => ({ x: (r() - 0.5) * 140, z: -18 - r() * 80 }) });
  floaters.layers.set(LAYER_DETAIL);
  root.add(floaters);
  const crysMat = new THREE.MeshStandardMaterial({ color: '#ffd36b', emissive: '#ffb347', emissiveIntensity: 2.2, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
  root.add(scatter(crystal(3), crysMat, { max: 30, seed: 19, minDist: 3, scale: [0.7, 2.2],
    sample: (r) => { const x = (r() - 0.5) * 50; const z = -7 - r() * 26; return Math.abs(x) < 7 && z > -9 ? null : { x, z }; } }));
  const glow = new THREE.PointLight('#ffb347', 30, 16, 2);
  glow.position.set(-9, 2, -9);
  const glow2 = glow.clone(); glow2.position.set(10, 2, -10);
  root.add(glow, glow2);

  root.add(ambientParticles('sand', 1200, new THREE.Box3(new THREE.Vector3(-22, 0.05, -10), new THREE.Vector3(22, 2.2, 6)), '#e8c896', t, 1.4));
  root.add(ambientParticles('motes', 400, new THREE.Box3(new THREE.Vector3(-16, 0.5, -10), new THREE.Vector3(16, 9, 4)), '#ffd8a0', t));

  const key = makeKeyLight('#ffd2a0', 3.0, new THREE.Vector3(-0.8, 0.7, -0.6), q);
  root.add(key, key.target);
  const fill = new THREE.DirectionalLight('#8a7aff', 0.8);
  fill.position.set(6, 8, 10);
  root.add(fill, new THREE.HemisphereLight('#ffb88a', '#3a2a2a', 0.75));
  root.add(rimLights('#ffb347', '#8a7aff', 45));

  const env = makeEnv(ctx.renderer, sky);
  return {
    root, floor, reflector, env, keyLight: key, accent: '#ffd36b',
    background: new THREE.Color('#1a1020'),
    fog: new THREE.FogExp2('#b07a6a', 0.0075),
    // sol baixo à frente da câmera: raios mais contidos para não lavar a tela
    sun: { position: sunDir.clone().multiplyScalar(300), color: new THREE.Color('#ffcc88'), strength: 0.5 },
    grading: { temperature: 0.28, tint: 0.05, contrast: 1.1, saturation: 1.06, gain: new THREE.Vector3(1.03, 1, 0.96), exposure: 0.96, bloomStrength: 0.7, bloomThreshold: 2.0, vignette: 0.42 },
    // areia muito iluminada passa de 1.0 em HDR: limiar maior deixa o bloom só nos emissivos
    update(_dt, time) { glow.intensity = 28 + Math.sin(time * 1.3) * 5; glow2.intensity = 28 + Math.cos(time * 1.1) * 5; },
    onQuality: baseQualityHandler(root, key, reflector),
    dispose() { disposeTree(root); reflector.dispose(); env.dispose(); },
  };
};
