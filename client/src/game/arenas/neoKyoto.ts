import * as THREE from 'three';
import { TEX } from '../engine/ProceduralTextures';
import { baseQualityHandler, disposeTree, makeEnv, makeFloor, makeKeyLight, rimLights, type ArenaFactory } from './Arena';
import { LAYER_DETAIL } from '../engine/PlanarReflector';
import { ambientParticles, createSky, lightBeam, rng, scatter } from './procedural';

/** Material de prédio noturno: janelas procedurais por posição de mundo, piscando, com neblina. */
function buildingMaterial(time: { value: number }, fogColor: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uFog: { value: fogColor }, uFogD: { value: 0.0065 } },
    vertexShader: `
      varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vDist;
      void main(){
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uFog; uniform float uFogD;
      varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vDist;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec3 n = normalize(vN);
        vec3 base = vec3(0.025, 0.03, 0.045);
        vec3 col = base * (0.6 + 0.4 * n.y);
        if (abs(n.y) < 0.5) {
          float u = abs(n.x) > abs(n.z) ? vW.z : vW.x;
          vec2 g = vec2(u * 1.1, vW.y * 0.75);
          vec2 cell = floor(g); vec2 f = fract(g);
          float win = step(0.15, f.x) * step(f.x, 0.85) * step(0.2, f.y) * step(f.y, 0.8);
          float id = h(cell + floor(vW.xz * 0.05) * 13.0);
          float lit = step(0.7, id) * win;
          float flick = 0.85 + 0.15 * sin(uTime * (1.0 + id * 3.0) + id * 50.0);
          vec3 wc = mix(vec3(1.0, 0.75, 0.45), vC * vec3(0.6, 0.85, 1.3), step(0.8, id));
          col += wc * lit * flick * (0.55 + id * 0.9);
          col += vec3(0.02, 0.03, 0.06) * win * (1.0 - lit);
          // faixa de neon nos andares
          col += vC * (1.0 - smoothstep( 0.0, 0.03, abs(fract(vW.y * 0.04) - 0.5))) * 0.8;
        }
        float fog = 1.0 - exp(-pow(vDist * uFogD, 1.4));
        gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
      }`,
  });
}

/** Letreiros de neon animados (padrões abstratos, sem texto). */
function neonSignMaterial(color: string, time: { value: number }, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uC: { value: new THREE.Color(color) }, uTime: time, uSeed: { value: seed } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uC; uniform float uTime; uniform float uSeed; varying vec2 vUv;
      void main(){
        vec2 g = vUv * vec2(3.0, 8.0);
        float bars = step(0.35, fract(g.y + floor(g.x) * 0.37 + uSeed)) * step(0.15, fract(g.x)) * step(fract(g.x), 0.85);
        float frame = 1.0 - step(0.06, vUv.x) * step(vUv.x, 0.94) * step(0.03, vUv.y) * step(vUv.y, 0.97);
        float flick = step(0.08, fract(sin(floor(uTime * 8.0 + uSeed * 10.0) * 91.3) * 437.0));
        vec3 c = uC * (bars * 1.8 + frame * 4.0) * (0.7 + 0.3 * flick);
        gl_FragColor = vec4(c + uC * 0.05, 1.0);
      }`,
  });
}

export const neoKyoto: ArenaFactory = (ctx) => {
  const root = new THREE.Group();
  const t = ctx.time;
  const q = ctx.quality;
  const fogColor = new THREE.Color('#170d28');

  const sky = createSky({
    top: '#030308', horizon: '#3b1650', bottom: '#07070c', sunDir: new THREE.Vector3(-0.3, 0.32, -1),
    sunColor: '#c8d4ff', sunSize: 0.004, sunIntensity: 0.8, stars: 0.4, clouds: 0.7, cloudColor: '#2c1d48',
  }, t);
  root.add(sky);

  const set = ctx.textures.get(TEX.WET_ASPHALT, ['#1c1e24', '#34373f', '#ffffff'], 7);
  const { floor, reflector } = makeFloor(ctx, set, { w: 46, d: 26, repeat: 5, reflect: 1.15, envIntensity: 0.6 });
  root.add(floor);

  // marcações do heliponto (emissivas)
  const markMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#38e1ff').multiplyScalar(2.2), toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [r0, r1] of [[5.3, 5.42], [5.65, 5.7]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 96), markMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    ring.scale.set(1, 0.42, 1);
    root.add(ring);
  }
  const chevMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2e7a').multiplyScalar(2.4), toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.08), chevMat);
    c.rotation.x = -Math.PI / 2;
    c.position.set(sx * (9.4 + i * 0.7), 0.004, -2.4);
    root.add(c);
  }

  // parapeito com faixa de neon no fundo da cobertura
  const postGeo = new THREE.BoxGeometry(0.08, 1.1, 0.08);
  postGeo.translate(0, 0.55, 0);
  const metal = new THREE.MeshStandardMaterial({ color: '#3a3f4a', metalness: 0.9, roughness: 0.35 });
  const posts = scatter(postGeo, metal, { max: 60, seed: 3, yaw: false, sample: (r) => ({ x: -23 + Math.floor(r() * 60) * 0.78, z: -6.2 }), minDist: 0.7 });
  posts.userData.fixedCount = true;
  root.add(posts);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(46, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2e7a').multiplyScalar(3), toneMapped: false }));
  rail.position.set(0, 1.1, -6.2);
  root.add(rail);

  // arranha-céus instanciados
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  bGeo.translate(0, 0.5, 0);
  const tints = ['#ff2e7a', '#38e1ff', '#8a5cff', '#ffb347'];
  const r = rng(11);
  const buildings = scatter(bGeo, buildingMaterial(t, fogColor), {
    max: Math.round(420 * 1), seed: 5, minDist: 9, yaw: false,
    sample: (rr) => {
      const x = (rr() - 0.5) * 360;
      const z = -18 - rr() * 200;
      if (Math.abs(x) < 26 && z > -40) return null;
      return { x, z };
    },
    scale: [1, 1],
    y: -40,
  });
  // alturas e larguras variadas
  const m = new THREE.Matrix4(); const p = new THREE.Vector3(); const qt = new THREE.Quaternion(); const s = new THREE.Vector3();
  for (let i = 0; i < buildings.count; i++) {
    buildings.getMatrixAt(i, m);
    m.decompose(p, qt, s);
    const dist = -p.z;
    s.set(5 + r() * 10, 50 + r() * (60 + dist * 0.6), 5 + r() * 10);
    m.compose(p, qt, s);
    buildings.setMatrixAt(i, m);
    buildings.setColorAt(i, new THREE.Color(tints[Math.floor(r() * tints.length)]));
  }
  buildings.instanceMatrix.needsUpdate = true;
  buildings.instanceColor!.needsUpdate = true;
  buildings.layers.set(LAYER_DETAIL);
  root.add(buildings);

  // letreiros de neon nos prédios próximos
  for (let i = 0; i < 9; i++) {
    const w = 1.5 + r() * 2.5, h = 4 + r() * 9;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), neonSignMaterial(tints[i % tints.length], t, r()));
    sign.position.set((r() - 0.5) * 70, 4 + r() * 18, -22 - r() * 18);
    sign.rotation.y = (r() - 0.5) * 0.6;
    root.add(sign);
  }

  // tráfego aéreo animado na GPU
  const carGeo = new THREE.BoxGeometry(1.4, 0.35, 0.6);
  const carMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2), toneMapped: false });
  const cars = scatter(carGeo, carMat, { max: 70, seed: 21, yaw: false, sample: (rr) => ({ x: (rr() - 0.5) * 300, z: -30 - rr() * 90 }), y: (_x, _z, rr) => 12 + rr() * 30, color: '#ffffff' });
  const carColors = [new THREE.Color(4, 0.6, 0.5), new THREE.Color(3, 3, 3.5), new THREE.Color(0.6, 2.5, 4)];
  for (let i = 0; i < cars.count; i++) cars.setColorAt(i, carColors[i % 3]);
  cars.instanceColor!.needsUpdate = true;
  carMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = t;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mat4 im = instanceMatrix;
          float lane = im[3].y;
          float dir = mod(floor(lane), 2.0) < 1.0 ? 1.0 : -1.0;
          im[3].x = mod(im[3].x + uTime * dir * (18.0 + mod(lane * 7.0, 10.0)) + 150.0, 300.0) - 150.0;
          mvPosition = im * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  root.add(cars);

  // holofotes volumétricos varrendo o céu
  const beams: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const b = lightBeam({ from: new THREE.Vector3(-45 + i * 30, -5, -70 - i * 10), to: new THREE.Vector3(-45 + i * 30, 120, -110), r0: 0.6, r1: 7, color: i % 2 ? '#8fb8ff' : '#ff9ad2', intensity: 0.22 }, t);
    beams.push(b);
    root.add(b);
  }
  // feixe sobre a arena (luz de serviço do heliponto)
  root.add(lightBeam({ from: new THREE.Vector3(0, 14, -3), to: new THREE.Vector3(0, 0, -1), r0: 0.4, r1: 4.6, color: '#bfe8ff', intensity: 0.12 }, t));

  // chuva
  root.add(ambientParticles('rain', Math.round(5200), new THREE.Box3(new THREE.Vector3(-16, 0, -10), new THREE.Vector3(16, 14, 8)), '#9fc4ff', t));

  // iluminação
  const key = makeKeyLight('#a8b8ff', 1.6, new THREE.Vector3(-0.6, 1.3, 0.9), q);
  root.add(key, key.target);
  root.add(new THREE.HemisphereLight('#5b3c92', '#0b0b12', 0.7));
  root.add(rimLights('#ff2e7a', '#38e1ff', 70));
  const under = new THREE.PointLight('#ff2e7a', 25, 14, 2);
  under.position.set(0, 0.6, -5.8);
  root.add(under);

  const env = makeEnv(ctx.renderer, sky);
  const onQ = baseQualityHandler(root, key, reflector);
  void q;

  return {
    root, floor, reflector, env, keyLight: key, accent: '#ff2e7a',
    background: new THREE.Color('#05050a'),
    fog: new THREE.FogExp2(fogColor, 0.011),
    sun: { position: new THREE.Vector3(-60, 64, -200), color: new THREE.Color('#9fb8ff'), strength: 0.55 },
    grading: { temperature: -0.3, tint: 0.18, contrast: 1.12, saturation: 1.18, lift: new THREE.Vector3(0.015, 0, 0.04), exposure: 1.05, bloomStrength: 1.05, bloomRadius: 0.6, vignette: 0.42 },
    update(_dt, time) {
      beams.forEach((b, i) => { b.rotation.z = Math.sin(time * 0.25 + i * 1.7) * 0.35; });
      under.intensity = 22 + Math.sin(time * 3) * 3;
    },
    onQuality: onQ,
    dispose() { disposeTree(root); reflector.dispose(); env.dispose(); },
  };
};
