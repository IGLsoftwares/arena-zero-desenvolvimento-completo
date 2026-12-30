import * as THREE from 'three';
import { TEX, repeatUV } from '../engine/ProceduralTextures';
import { LAYER_DETAIL } from '../engine/PlanarReflector';
import { baseQualityHandler, disposeTree, makeEnv, makeFloor, makeKeyLight, rimLights, type ArenaFactory } from './Arena';
import { ambientParticles, createSky, lightBeam, rng, scatter, swayPatch } from './procedural';
import { canopy, grassBlade, mushroomCap, mushroomStem, rock, treeTrunk } from './props';

export const floresta: ArenaFactory = (ctx) => {
  const root = new THREE.Group();
  const t = ctx.time;
  const q = ctx.quality;
  const sunDir = new THREE.Vector3(0.15, 0.85, -0.5).normalize();

  const sky = createSky({
    top: '#0b2433', horizon: '#3e8f7c', bottom: '#0a1a14', sunDir, sunColor: '#d8ffe0', sunSize: 0.01, sunIntensity: 1.2,
    stars: 0.15, clouds: 0.3, cloudColor: '#7fc4b0', aurora: 0.6,
  }, t);
  root.add(sky);

  const ground = ctx.textures.get(TEX.FOREST_GROUND, ['#3a5a2a', '#4a3a26', '#7a5a2a'], 4);
  const { floor, reflector } = makeFloor(ctx, ground, { w: 60, d: 36, repeat: 7, reflect: 0.18 });
  root.add(floor);

  // árvores colossais
  const bark = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(bark, ctx.textures.get(TEX.BARK, ['#5a4232', '#2a1c14', '#000000'], 2));
  const trunkGeo = repeatUV(treeTrunk(26, 1.4, 5), 3, 5);
  const trunks = scatter(trunkGeo, bark, { max: 34, seed: 9, minDist: 7, castShadow: true, scale: [0.8, 1.5],
    sample: (r) => { const x = (r() - 0.5) * 120; const z = -9 - r() * 70; return Math.abs(x) < 10 && z > -16 ? null : { x, z }; } });
  root.add(trunks);
  const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
  swayPatch(leafMat, t, { amp: 0.004, speed: 0.6, mode: 'wind' });
  const leaves = new THREE.InstancedMesh(canopy(7), leafMat, trunks.count * 2);
  const m = new THREE.Matrix4(); const p = new THREE.Vector3(); const qq = new THREE.Quaternion(); const s = new THREE.Vector3();
  const r = rng(5);
  let k = 0;
  for (let i = 0; i < trunks.count; i++) {
    trunks.getMatrixAt(i, m); m.decompose(p, qq, s);
    for (let j = 0; j < 2; j++) {
      const pp = p.clone().add(new THREE.Vector3((r() - 0.5) * 6, 22 * s.y + j * 4, (r() - 0.5) * 6));
      m.compose(pp, qq, new THREE.Vector3(3, 2.4, 3).multiplyScalar(s.x * (0.9 + r() * 0.4)));
      leaves.setMatrixAt(k, m);
      leaves.setColorAt(k++, new THREE.Color().setHSL(0.33 + r() * 0.08, 0.45, 0.18 + r() * 0.08));
    }
  }
  leaves.count = k;
  leaves.userData.fixedCount = true;
  leaves.castShadow = true;
  root.add(leaves);

  // cogumelos luminosos (chapéus emissivos HDR)
  const stemMat = new THREE.MeshStandardMaterial({ color: '#d8d2c0', roughness: 0.7 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, emissive: '#ffffff', emissiveIntensity: 1 });
  capMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\ntotalEmissiveRadiance = vColor * 2.4;\n#endif');
  };
  const shroomSample = (rr: () => number) => {
    const x = (rr() - 0.5) * 40; const z = (rr() - 0.5) * 22 - 4;
    return Math.abs(z) < 2.2 && Math.abs(x) < 11 ? null : { x, z };
  };
  const stems = scatter(mushroomStem(), stemMat, { max: 260, seed: 17, sample: shroomSample, scale: [0.4, 1.6], minDist: 0.35 });
  const caps = new THREE.InstancedMesh(mushroomCap(), capMat, stems.count);
  const capColors = ['#3dffd0', '#4aa8ff', '#ff6ad5', '#b6ff6a'];
  for (let i = 0; i < stems.count; i++) {
    stems.getMatrixAt(i, m);
    caps.setMatrixAt(i, m);
    caps.setColorAt(i, new THREE.Color(capColors[Math.floor(r() * capColors.length)]));
  }
  caps.count = stems.count;
  caps.userData.maxCount = stems.count;
  root.add(stems, caps);

  // grama com vento
  const grassMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide });
  swayPatch(grassMat, t, { amp: 0.35, speed: 2.2, mode: 'wind' });
  const grass = scatter(grassBlade(), grassMat, { max: 4200, seed: 23, color: '#4f7a34', colorJitter: 0.6, scale: [0.6, 1.3],
    sample: (rr) => { const x = (rr() - 0.5) * 50; const z = (rr() - 0.5) * 28 - 3; return Math.abs(z) < 1.9 && Math.abs(x) < 10 ? (rr() < 0.08 ? { x, z } : null) : { x, z }; } });
  grass.layers.set(LAYER_DETAIL);
  root.add(grass);

  // rochas com musgo
  const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(rockMat, ctx.textures.get(TEX.ROCK, ['#6a7a62', '#3a4234', '#000000'], 3));
  root.add(scatter(rock(2), rockMat, { max: 40, seed: 31, minDist: 3, scale: [0.4, 1.6], castShadow: true,
    sample: (rr) => { const x = (rr() - 0.5) * 60; const z = -5 - rr() * 30; return Math.abs(x) < 9 && z > -7 ? null : { x, z }; } }));

  // feixes de luz pela copa
  for (let i = 0; i < 7; i++) {
    const x = -18 + i * 6 + (r() - 0.5) * 3;
    root.add(lightBeam({ from: new THREE.Vector3(x + 4, 28, -14 - r() * 10), to: new THREE.Vector3(x, 0, -2 + r() * 3), r0: 0.6, r1: 2.6, color: '#c8ffd8', intensity: 0.14 }, t));
  }
  root.add(ambientParticles('fireflies', 380, new THREE.Box3(new THREE.Vector3(-18, 0.3, -12), new THREE.Vector3(18, 6, 5)), '#d8ff7a', t, 1.1));
  root.add(ambientParticles('motes', 400, new THREE.Box3(new THREE.Vector3(-14, 0.3, -8), new THREE.Vector3(14, 8, 4)), '#a8ffe0', t));

  const key = makeKeyLight('#d8ffe8', 2.2, new THREE.Vector3(0.3, 1.4, 0.4), q);
  root.add(key, key.target);
  root.add(new THREE.HemisphereLight('#4ac4a0', '#1a1a10', 0.8));
  root.add(rimLights('#3dffb0', '#4aa8ff', 55));

  const env = makeEnv(ctx.renderer, sky);
  return {
    root, floor, reflector, env, keyLight: key, accent: '#3dffb0',
    background: new THREE.Color('#06140f'),
    fog: new THREE.FogExp2('#0e2a24', 0.02),
    sun: { position: sunDir.clone().multiplyScalar(300), color: new THREE.Color('#d8ffe8'), strength: 0.9 },
    grading: { temperature: -0.1, tint: -0.15, contrast: 1.08, saturation: 1.15, lift: new THREE.Vector3(0, 0.02, 0.025), exposure: 1.08, bloomStrength: 0.95, vignette: 0.42 },
    update() {},
    onQuality: baseQualityHandler(root, key, reflector),
    dispose() { disposeTree(root); reflector.dispose(); env.dispose(); },
  };
};
