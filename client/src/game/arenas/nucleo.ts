import * as THREE from 'three';
import { TEX, repeatUV } from '../engine/ProceduralTextures';
import { LAYER_DETAIL } from '../engine/PlanarReflector';
import { baseQualityHandler, disposeTree, makeEnv, makeFloor, makeKeyLight, rimLights, type ArenaFactory } from './Arena';
import { ambientParticles, createSky, lightBeam, scatter } from './procedural';
import { spectator } from './props';

/** Plateia holográfica: silhuetas aditivas que piscam e pulam na GPU. */
function crowdMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uHype: { value: 0 } },
    vertexShader: `uniform float uTime; uniform float uHype; varying vec3 vC; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){
        mat4 im = instanceMatrix;
        float ph = dot(im[3].xyz, vec3(0.31, 0.0, 0.17));
        float jump = max(0.0, sin(uTime * (3.0 + uHype * 4.0) + ph * 7.0)) * (0.05 + uHype * 0.3);
        vec4 w = modelMatrix * im * vec4(position + vec3(0.0, jump, 0.0), 1.0);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        vY = position.y; vec4 mv = viewMatrix * w; vN = normalize(normalMatrix * mat3(im) * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uTime; varying vec3 vC; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
        float scan = 0.7 + 0.3 * step(0.5, fract(vY * 18.0 - uTime * 2.0));
        gl_FragColor = vec4(vC * (0.25 + f * 1.4) * scan, 1.0);
      }`,
  });
}

function screenMaterial(time: { value: number }, color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uC: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uC; varying vec2 vUv;
      void main(){
        vec2 uv = vUv;
        float bars = 0.0;
        for (int i = 0; i < 12; i++) { float fi = float(i); float hgt = 0.3 + 0.6 * abs(sin(uTime * (1.0 + fi * 0.17) + fi)); bars += step(abs(uv.x - (fi + 0.5) / 12.0), 0.03) * step(uv.y, hgt); }
        float grid = step(0.95, fract(uv.x * 40.0)) + step(0.95, fract(uv.y * 20.0));
        float frame = 1.0 - step(0.02, uv.x) * step(uv.x, 0.98) * step(0.04, uv.y) * step(uv.y, 0.96);
        vec3 c = uC * (bars * 1.6 + grid * 0.15 + frame * 3.0) + vec3(0.01, 0.015, 0.02);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

export const nucleo: ArenaFactory = (ctx) => {
  const root = new THREE.Group();
  const t = ctx.time;
  const q = ctx.quality;

  const sky = createSky({ top: '#020306', horizon: '#081422', bottom: '#020306', sunDir: new THREE.Vector3(0, 1, 0), sunColor: '#000000', sunSize: 0.001, sunIntensity: 0, stars: 0, clouds: 0, cloudColor: '#000000' }, t);
  root.add(sky);

  const hex = ctx.textures.get(TEX.HEX_PANEL, ['#1c222b', '#2b3440', '#38e1ff'], 12);
  const { floor, reflector } = makeFloor(ctx, hex, { w: 44, d: 26, repeat: 3.5, reflect: 0.95, emissive: true, emissiveColor: '#ffffff', envIntensity: 0.8 });
  root.add(floor);

  // parede da arena com faixa de LED animada
  const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  ctx.textures.apply(wallMat, ctx.textures.get(TEX.METAL_PANEL, ['#2a3038', '#3a424e', '#000000'], 4));
  const wall = new THREE.Mesh(repeatUV(new THREE.CylinderGeometry(24, 24, 4, 96, 1, true, Math.PI * 0.62, Math.PI * 0.76), 16, 1), wallMat);
  wall.material.side = THREE.BackSide;
  wall.position.set(0, 2, 12);
  wall.receiveShadow = true;
  root.add(wall);
  const ledMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { uTime: t },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){ float x = vUv.x * 60.0 - uTime * 6.0; vec3 a = vec3(0.2, 2.4, 3.2); vec3 b = vec3(3.2, 0.3, 1.6);
        vec3 c = mix(a, b, 0.5 + 0.5 * sin(x * 0.3)); float dash = step(0.3, fract(x)); gl_FragColor = vec4(c * (0.4 + dash), 1.0); }`,
  });
  const led = new THREE.Mesh(new THREE.CylinderGeometry(23.9, 23.9, 0.18, 96, 1, true, Math.PI * 0.62, Math.PI * 0.76), ledMat);
  led.position.set(0, 3.2, 12);
  root.add(led);

  // arquibancadas com plateia holográfica
  const crowdCols = ['#38e1ff', '#ff2b8a', '#8a5cff', '#3dffb0'];
  const crowd = scatter(spectator(), crowdMaterial(t), { max: 900, seed: 3, yaw: false, minDist: 0.62,
    sample: (r) => {
      const a = Math.PI * (1.12 + r() * 0.76);
      const row = Math.floor(r() * 9);
      const rad = 26 + row * 1.4;
      return { x: Math.cos(a) * rad, z: 12 + Math.sin(a) * rad };
    },
    y: (x, z) => { const rad = Math.hypot(x, z - 12); return 4 + (rad - 26) * 0.9; }, scale: [0.9, 1.1] });
  for (let i = 0; i < crowd.count; i++) crowd.setColorAt(i, new THREE.Color(crowdCols[i % 4]).multiplyScalar(0.8 + (i % 7) * 0.08));
  crowd.instanceColor!.needsUpdate = true;
  crowd.layers.set(LAYER_DETAIL);
  root.add(crowd);
  const crowdUniforms = (crowd.material as THREE.ShaderMaterial).uniforms;

  // telões
  for (const [x, ry, c] of [[-13, 0.35, '#38e1ff'], [13, -0.35, '#ff2b8a']] as const) {
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), screenMaterial(t, c));
    sc.position.set(x, 9, -17);
    sc.rotation.y = ry;
    root.add(sc);
  }

  // treliça superior e holofotes volumétricos
  const truss = new THREE.Mesh(new THREE.TorusGeometry(15, 0.25, 8, 64), new THREE.MeshStandardMaterial({ color: '#3a3f48', metalness: 0.9, roughness: 0.4 }));
  truss.rotation.x = Math.PI / 2;
  truss.position.set(0, 16, -2);
  root.add(truss);
  const beams: THREE.Mesh[] = [];
  const beamCols = ['#bfe8ff', '#ff6ab8', '#7af0ff', '#c8a8ff'];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const from = new THREE.Vector3(Math.cos(a) * 15, 16, -2 + Math.sin(a) * 15);
    const b = lightBeam({ from, to: new THREE.Vector3(Math.cos(a) * 3, 0, Math.sin(a) * 2), r0: 0.35, r1: 2.8, color: beamCols[i % 4], intensity: 0.2 }, t);
    beams.push(b);
    root.add(b);
  }
  root.add(ambientParticles('motes', 600, new THREE.Box3(new THREE.Vector3(-15, 0.5, -10), new THREE.Vector3(15, 12, 6)), '#9fdcff', t));

  const key = makeKeyLight('#e8f4ff', 2.4, new THREE.Vector3(0.2, 1.6, 0.8), q);
  root.add(key, key.target);
  const spotA = new THREE.SpotLight('#38e1ff', 220, 30, 0.42, 0.6, 2);
  spotA.position.set(-10, 14, -4);
  spotA.target.position.set(-1.5, 0, 0);
  const spotB = new THREE.SpotLight('#ff2b8a', 220, 30, 0.42, 0.6, 2);
  spotB.position.set(10, 14, -4);
  spotB.target.position.set(1.5, 0, 0);
  root.add(spotA, spotA.target, spotB, spotB.target, new THREE.HemisphereLight('#3a6a9a', '#0a0a10', 0.5));
  root.add(rimLights('#38e1ff', '#ff2b8a', 70));

  const area = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: '#1a3a5a', side: THREE.BackSide }));
  const env2 = makeEnv(ctx.renderer, area);
  return {
    root, floor, reflector, env: env2, keyLight: key, accent: '#38e1ff',
    background: new THREE.Color('#020306'),
    fog: new THREE.FogExp2('#04080f', 0.012),
    grading: { temperature: -0.15, tint: 0.05, contrast: 1.16, saturation: 1.12, exposure: 1.06, bloomStrength: 1.1, bloomRadius: 0.62, vignette: 0.45 },
    update(_dt, time) {
      beams.forEach((b, i) => { b.rotation.z = Math.sin(time * 0.6 + i) * 0.25; b.rotation.x = Math.cos(time * 0.5 + i * 1.3) * 0.2; });
      crowdUniforms.uHype.value = Math.max(0, (crowdUniforms.uHype.value as number) - 0.01);
    },
    onQuality: baseQualityHandler(root, key, reflector),
    dispose() { disposeTree(root); reflector.dispose(); env2.dispose(); },
    // a cena de luta aumenta a empolgação da plateia em golpes fortes
    hype: (v: number) => { crowdUniforms.uHype.value = Math.min(1, (crowdUniforms.uHype.value as number) + v); },
  };
};
