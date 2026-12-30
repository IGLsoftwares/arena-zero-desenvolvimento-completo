import * as THREE from 'three';
import { TEX, repeatUV } from '../engine/ProceduralTextures';
import { LAYER_DETAIL } from '../engine/PlanarReflector';
import { baseQualityHandler, disposeTree, makeEnv, makeFloor, makeKeyLight, rimLights, type ArenaFactory } from './Arena';
import { ambientParticles, createSky, lightBeam, rng, scatter, swayPatch } from './procedural';
import { arch, canopy, lanternGeometry, pillar, rock, treeTrunk } from './props';

export const templo: ArenaFactory = (ctx) => {
  const root = new THREE.Group();
  const t = ctx.time;
  const q = ctx.quality;
  const sunDir = new THREE.Vector3(0.12, 0.1, -1).normalize();

  const sky = createSky({
    top: '#22335f', horizon: '#ff9a5a', bottom: '#3a2622', sunDir, sunColor: '#ffb36b', sunSize: 0.012, sunIntensity: 1.6,
    stars: 0, clouds: 0.8, cloudColor: '#ffb08a',
  }, t);
  root.add(sky);

  const tiles = ctx.textures.get(TEX.STONE_TILES, ['#8f7f6b', '#a5927a', '#3a312a'], 3);
  const { floor, reflector } = makeFloor(ctx, tiles, { w: 46, d: 26, repeat: 6, reflect: 0.42 });
  root.add(floor);

  // colunatas
  const stone = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(stone, ctx.textures.get(TEX.SANDSTONE, ['#b9a184', '#d2bc9c', '#6a5640'], 9));
  const colGeo = repeatUV(pillar(0.55, 9, 14, false, 1), 2, 3);
  const brokenGeo = repeatUV(pillar(0.55, 9, 14, true, 4), 2, 3);
  const cols = scatter(colGeo, stone, { max: 22, seed: 2, yaw: true, sample: (r) => { const i = Math.floor(r() * 22); return { x: -21 + i * 2.0 * (i % 2 ? 1 : 1), z: i % 2 ? -8.5 : -11 }; }, minDist: 3.4, castShadow: true, scale: [0.95, 1.05] });
  cols.userData.fixedCount = true;
  root.add(cols);
  const broken = scatter(brokenGeo, stone, { max: 30, seed: 8, minDist: 4, castShadow: false, scale: [0.6, 1.1], tilt: 0.08,
    sample: (r) => { const x = (r() - 0.5) * 80; const z = -14 - r() * 30; return Math.abs(x) < 6 && z > -20 ? null : { x, z }; } });
  broken.layers.set(LAYER_DETAIL);
  root.add(broken);

  // portal de pedra central e templo distante
  const gate = new THREE.Mesh(repeatUV(arch(4.2, 7, 1.4), 0.2, 0.2), stone);
  gate.position.set(0, 0, -13.5);
  gate.castShadow = true;
  root.add(gate);
  const steps = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(repeatUV(new THREE.BoxGeometry(60 - i * 4, 0.45, 6), 6, 1), stone);
    st.position.set(0, -0.2 + i * 0.45, -17 - i * 3.2);
    st.receiveShadow = true;
    steps.add(st);
  }
  const hall = new THREE.Mesh(repeatUV(new THREE.BoxGeometry(36, 14, 12), 4, 2), stone);
  hall.position.set(0, 9, -42);
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-24, 0); roofShape.quadraticCurveTo(-10, 2, 0, 9); roofShape.quadraticCurveTo(10, 2, 24, 0); roofShape.lineTo(-24, 0);
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 16, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#4a2f2a', roughness: 0.7, metalness: 0.2 }));
  roof.position.set(0, 16, -50);
  steps.add(hall, roof);
  root.add(steps);

  // montanhas distantes
  const mtnMat = new THREE.MeshStandardMaterial({ color: '#6a4b5a', roughness: 1 });
  const mtns = scatter(rock(5, 3), mtnMat, { max: 26, seed: 4, minDist: 28, scale: [22, 46], stretch: [1.4, 1.1, 1], y: -6,
    sample: (r) => ({ x: (r() - 0.5) * 420, z: -150 - r() * 120 }) });
  mtns.layers.set(LAYER_DETAIL);
  root.add(mtns);

  // árvores floridas nas laterais (balançam ao vento na GPU)
  const bark = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(bark, ctx.textures.get(TEX.BARK, ['#4a3026', '#2a1a14', '#000000'], 6));
  const trunks = scatter(repeatUV(treeTrunk(5, 0.35, 2), 2, 2), bark, { max: 10, seed: 13, minDist: 6, castShadow: true, scale: [0.9, 1.3],
    sample: (r) => { const side = r() < 0.5 ? -1 : 1; return { x: side * (14 + r() * 16), z: -6 - r() * 14 }; } });
  root.add(trunks);
  const blossomMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  swayPatch(blossomMat, t, { amp: 0.03, speed: 1.2, mode: 'wind' });
  const blossoms = new THREE.InstancedMesh(canopy(3), blossomMat, trunks.count);
  const m = new THREE.Matrix4(); const p = new THREE.Vector3(); const qq = new THREE.Quaternion(); const s = new THREE.Vector3();
  const r = rng(3);
  for (let i = 0; i < trunks.count; i++) {
    trunks.getMatrixAt(i, m); m.decompose(p, qq, s);
    p.y += 5 * s.y; s.multiplyScalar(0.9);
    m.compose(p, qq, s);
    blossoms.setMatrixAt(i, m);
    blossoms.setColorAt(i, new THREE.Color().setHSL(0.94 + r() * 0.04, 0.6, 0.72 + r() * 0.1));
  }
  blossoms.castShadow = true;
  blossoms.userData.fixedCount = true;
  root.add(blossoms);

  // lanternas de pedra com fogo
  const lanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb36b').multiplyScalar(3.2), toneMapped: false });
  const lanternPos = [[-7.5, -7.2], [7.5, -7.2], [-15, -9], [15, -9]];
  const flames: THREE.PointLight[] = [];
  for (const [x, z] of lanternPos) {
    const base = new THREE.Mesh(repeatUV(new THREE.CylinderGeometry(0.22, 0.32, 1.3, 10), 1, 1), stone);
    base.position.set(x, 0.65, z);
    base.castShadow = true;
    const lamp = new THREE.Mesh(lanternGeometry(), lanternMat);
    lamp.position.set(x, 1.3, z);
    const light = new THREE.PointLight('#ff9a4a', 14, 9, 2);
    light.position.set(x, 1.6, z);
    flames.push(light);
    root.add(base, lamp, light);
  }

  // raios de sol entre as colunas (volumétricos) + pétalas
  for (let i = 0; i < 6; i++) {
    const x = -15 + i * 6;
    root.add(lightBeam({ from: new THREE.Vector3(x + sunDir.x * 30, 14, -30), to: new THREE.Vector3(x * 0.7, 0, 1), r0: 0.4, r1: 1.8, color: '#ffbf80', intensity: 0.12 }, t));
  }
  root.add(ambientParticles('petals', 600, new THREE.Box3(new THREE.Vector3(-18, 0, -12), new THREE.Vector3(18, 10, 6)), '#ffc2d6', t, 1.2));
  root.add(ambientParticles('dust', 500, new THREE.Box3(new THREE.Vector3(-14, 0.2, -8), new THREE.Vector3(14, 7, 5)), '#ffd2a0', t));

  const key = makeKeyLight('#ffc48a', 3.2, new THREE.Vector3(-0.35, 0.65, -1), q);
  root.add(key, key.target);
  const fill = new THREE.DirectionalLight('#7a9cff', 0.7);
  fill.position.set(4, 6, 10);
  root.add(fill, new THREE.HemisphereLight('#ffb889', '#3a2a24', 0.8));
  root.add(rimLights('#ff8a3a', '#ffd06b', 45));

  const env = makeEnv(ctx.renderer, sky);
  const onQ = baseQualityHandler(root, key, reflector);
  return {
    root, floor, reflector, env, keyLight: key, accent: '#ffb347',
    background: new THREE.Color('#2a1a1a'),
    fog: new THREE.FogExp2('#c98a6a', 0.0065),
    sun: { position: sunDir.clone().multiplyScalar(300), color: new THREE.Color('#ffc07a'), strength: 1.25 },
    grading: { temperature: 0.35, tint: 0.02, contrast: 1.08, saturation: 1.12, gain: new THREE.Vector3(1.04, 1, 0.95), exposure: 1.0, bloomStrength: 0.8, vignette: 0.36 },
    update(_dt, time) { flames.forEach((f, i) => { f.intensity = 12 + Math.sin(time * 9 + i * 2) * 2 + Math.sin(time * 23 + i) * 1.2; }); },
    onQuality: onQ,
    dispose() { disposeTree(root); reflector.dispose(); env.dispose(); },
  };
};
