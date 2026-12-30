import * as THREE from 'three';

/** Utilitários procedurais (CPU): PRNG semeado e ruído de valor 3D. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x: number, y: number, z: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}

export function fbm3(x: number, y: number, z: number, oct = 4): number {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += noise3(x * f, y * f, z * f) * a; n += a; a *= 0.5; f *= 2; }
  return s / n;
}

/** Desloca os vértices de uma geometria por ruído ao longo da normal. */
export function displace(geo: THREE.BufferGeometry, amount: number, freq: number, seed = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const merged = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    let d = merged.get(key);
    if (d === undefined) { d = (fbm3(v.x * freq + seed, v.y * freq, v.z * freq) - 0.5) * 2 * amount; merged.set(key, d); }
    const n = v.clone().normalize();
    pos.setXYZ(i, v.x + n.x * d, v.y + n.y * d, v.z + n.z * d);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- instanciamento procedural

export interface ScatterOptions {
  max: number;
  seed: number;
  /** amostrador de posição; retorne null para rejeitar */
  sample: (r: () => number) => { x: number; z: number } | null;
  minDist?: number;
  scale?: [number, number];
  /** escala não uniforme adicional por eixo */
  stretch?: [number, number, number];
  y?: number | ((x: number, z: number, r: () => number) => number);
  yaw?: boolean;
  tilt?: number;
  color?: THREE.ColorRepresentation;
  colorJitter?: number;
  castShadow?: boolean;
}

/**
 * Espalha instâncias com amostragem de Poisson (rejeição em grade), transformações aleatórias
 * e cor por instância. Gera o máximo para "ultra"; a qualidade ajusta `count` sem recriar.
 */
export function scatter(geo: THREE.BufferGeometry, mat: THREE.Material, o: ScatterOptions): THREE.InstancedMesh {
  const r = rng(o.seed);
  const mesh = new THREE.InstancedMesh(geo, mat, o.max);
  const md = o.minDist ?? 0;
  const cell = Math.max(0.5, md);
  const grid = new Map<string, [number, number][]>();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const base = new THREE.Color(o.color ?? 0xffffff);
  const c = new THREE.Color();
  let n = 0;
  for (let tries = 0; n < o.max && tries < o.max * 40; tries++) {
    const pt = o.sample(r);
    if (!pt) continue;
    if (md > 0) {
      const gx = Math.floor(pt.x / cell), gz = Math.floor(pt.z / cell);
      let ok = true;
      for (let dx = -1; dx <= 1 && ok; dx++) for (let dz = -1; dz <= 1 && ok; dz++) {
        for (const [ox, oz] of grid.get(`${gx + dx},${gz + dz}`) ?? []) {
          if ((ox - pt.x) ** 2 + (oz - pt.z) ** 2 < md * md) { ok = false; break; }
        }
      }
      if (!ok) continue;
      const k = `${gx},${gz}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push([pt.x, pt.z]);
    }
    const [s0, s1] = o.scale ?? [1, 1];
    const sc = s0 + (s1 - s0) * r();
    const st = o.stretch ?? [1, 1, 1];
    s.set(sc * st[0], sc * st[1], sc * st[2]);
    const y = typeof o.y === 'function' ? o.y(pt.x, pt.z, r) : (o.y ?? 0);
    p.set(pt.x, y, pt.z);
    e.set((r() - 0.5) * (o.tilt ?? 0), o.yaw === false ? 0 : r() * Math.PI * 2, (r() - 0.5) * (o.tilt ?? 0));
    q.setFromEuler(e);
    m.compose(p, q, s);
    mesh.setMatrixAt(n, m);
    const j = o.colorJitter ?? 0;
    c.copy(base).offsetHSL((r() - 0.5) * j * 0.15, (r() - 0.5) * j * 0.3, (r() - 0.5) * j * 0.4);
    mesh.setColorAt(n, c);
    n++;
  }
  mesh.count = n;
  mesh.userData.maxCount = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = !!o.castShadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  mesh.frustumCulled = false;
  return mesh;
}

/** Ajusta a densidade de instâncias conforme a qualidade (sem realocar). */
export function applyDensity(root: THREE.Object3D, density: number): void {
  root.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (im.isInstancedMesh && im.userData.maxCount !== undefined && !im.userData.fixedCount) {
      im.count = Math.max(1, Math.floor((im.userData.maxCount as number) * Math.min(1, density / 1.5)));
    }
  });
}

/** Animação de vento/flutuação executada na GPU para instâncias. */
export function swayPatch(mat: THREE.Material, time: { value: number }, opts: { amp: number; speed: number; mode: 'wind' | 'bob' | 'spin' }): void {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    shader.uniforms.uSwayTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSwayTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  float ph = dot(instanceMatrix[3].xyz, vec3(0.37, 0.11, 0.23));
#else
  float ph = 0.0;
#endif
${opts.mode === 'wind'
    ? `transformed.x += sin(uSwayTime * ${opts.speed.toFixed(3)} + ph) * ${opts.amp.toFixed(3)} * max(0.0, position.y) * max(0.0, position.y);
       transformed.z += cos(uSwayTime * ${(opts.speed * 0.7).toFixed(3)} + ph * 1.3) * ${(opts.amp * 0.5).toFixed(3)} * max(0.0, position.y);`
    : opts.mode === 'bob'
      ? `transformed.y += sin(uSwayTime * ${opts.speed.toFixed(3)} + ph * 6.0) * ${opts.amp.toFixed(3)};`
      : `float a = uSwayTime * ${opts.speed.toFixed(3)} + ph; transformed.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * transformed.xz;`}`);
  };
  mat.customProgramCacheKey = () => `sway-${opts.mode}-${opts.amp}-${opts.speed}`;
}

// ---------------------------------------------------------------- céu

export interface SkyParams {
  top: string; horizon: string; bottom: string;
  sunDir: THREE.Vector3; sunColor: string; sunSize: number; sunIntensity: number;
  stars: number; clouds: number; cloudColor: string;
  hole?: boolean; aurora?: number; planet?: boolean;
}

export function createSky(p: SkyParams, time: { value: number }): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(p.top) }, uHorizon: { value: new THREE.Color(p.horizon) }, uBottom: { value: new THREE.Color(p.bottom) },
      uSunDir: { value: p.sunDir.clone().normalize() }, uSunColor: { value: new THREE.Color(p.sunColor) }, uSunSize: { value: p.sunSize }, uSunI: { value: p.sunIntensity },
      uStars: { value: p.stars }, uClouds: { value: p.clouds }, uCloudColor: { value: new THREE.Color(p.cloudColor) },
      uHole: { value: p.hole ? 1 : 0 }, uAurora: { value: p.aurora ?? 0 }, uPlanet: { value: p.planet ? 1 : 0 }, uTime: time,
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor, uCloudColor;
      uniform float uSunSize, uSunI, uStars, uClouds, uHole, uAurora, uPlanet, uTime;
      varying vec3 vDir;
      float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += n3(p) * a; p *= 2.03; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = y > 0.0 ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(uHorizon, uBottom, pow(clamp(-y * 3.0, 0.0, 1.0), 0.7));
        float sd = max(0.0, dot(d, uSunDir));
        col += uSunColor * pow(sd, 6.0) * 0.35 * uSunI;
        col += uSunColor * smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.6, sd) * 6.0 * uSunI;
        if (uStars > 0.0 && y > -0.05) {
          vec3 sp = d * 220.0;
          float st = pow(h(floor(sp)), 40.0) * uStars * (0.6 + 0.4 * sin(uTime * 2.0 + h(floor(sp) + 3.0) * 20.0));
          col += vec3(st) * smoothstep(-0.05, 0.25, y) * 3.0;
        }
        if (uClouds > 0.0 && y > -0.02) {
          vec2 cuv = d.xz / (y + 0.18) * 1.4;
          float c = fbm(vec3(cuv + uTime * 0.01, uTime * 0.005));
          c = smoothstep(0.45, 0.85, c) * uClouds * smoothstep(0.0, 0.2, y);
          vec3 cc = uCloudColor * (0.6 + pow(sd, 3.0) * 1.2);
          col = mix(col, cc, c);
        }
        if (uAurora > 0.0) {
          float a = fbm(vec3(d.x * 3.0, d.y * 8.0 - uTime * 0.05, d.z * 3.0));
          col += vec3(0.2, 1.0, 0.7) * smoothstep(0.55, 0.8, a) * smoothstep(0.1, 0.5, y) * uAurora;
        }
        if (uPlanet > 0.0) {
          vec3 pd = normalize(vec3(-0.55, 0.42, -0.72));
          float pdist = acos(clamp(dot(d, pd), -1.0, 1.0));
          float body = (1.0 - smoothstep( 0.2, 0.205, pdist));
          vec3 pc = mix(vec3(0.95, 0.62, 0.45), vec3(0.55, 0.4, 0.75), fbm(d * 20.0)) * (0.4 + 0.6 * clamp(dot(d - pd, uSunDir) * 4.0 + 0.6, 0.0, 1.0));
          col = mix(col, pc, body);
          vec3 rel = d - pd;
          float ring = abs(dot(rel, normalize(vec3(0.2, 1.0, 0.25))));
          float rr = length(rel);
          col += vec3(1.0, 0.85, 0.6) * (1.0 - smoothstep( 0.0, 0.012, ring)) * smoothstep(0.24, 0.3, rr) * (1.0 - smoothstep( 0.4, 0.48, rr)) * 0.8 * (1.0 - body);
        }
        if (uHole > 0.0) {
          vec3 bd = normalize(vec3(0.1, 0.28, -1.0));
          float bdist = acos(clamp(dot(d, bd), -1.0, 1.0));
          vec3 ax = normalize(cross(bd, vec3(0, 1, 0)));
          vec3 ay = cross(ax, bd);
          vec2 q = vec2(dot(d, ax), dot(d, ay));
          float ang = atan(q.y, q.x);
          float swirl = fbm(vec3(ang * 2.0 + bdist * 30.0 - uTime * 0.6, bdist * 18.0, uTime * 0.1));
          float disc = (1.0 - smoothstep( 0.14, 0.42, bdist)) * smoothstep(0.075, 0.1, bdist);
          // disco de acreção: HDR moderado na área grande (o bloom amplifica áreas extensas);
          // o anel de fótons, fino, é que leva o brilho mais forte
          col += mix(vec3(1.4, 0.5, 2.6), vec3(3.0, 1.6, 0.8), smoothstep(0.1, 0.3, bdist)) * disc * (0.4 + swirl) * 0.6;
          col += vec3(2.2, 1.6, 3.2) * (1.0 - smoothstep( 0.0, 0.012, abs(bdist - 0.083))) * 1.6;
          col *= smoothstep(0.072, 0.08, bdist);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// ---------------------------------------------------------------- luz volumétrica

/** Feixe de luz volumétrico (cone aditivo com bordas suaves e poeira animada). */
export function lightBeam(opts: { from: THREE.Vector3; to: THREE.Vector3; r0: number; r1: number; color: string; intensity: number }, time: { value: number }): THREE.Mesh {
  const len = opts.from.distanceTo(opts.to);
  const geo = new THREE.CylinderGeometry(opts.r0, opts.r1, len, 32, 12, true);
  geo.translate(0, -len / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(opts.color) }, uI: { value: opts.intensity }, uLen: { value: len }, uTime: time },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vT; varying vec3 vW;
      uniform float uLen;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vT = -position.y / uLen; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uI; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vT; varying vec3 vW;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
        float fall = smoothstep(0.0, 0.08, vT) * pow(1.0 - vT, 1.6);
        float dust = 0.75 + 0.25 * sin(vW.y * 3.0 + uTime * 0.7 + sin(vW.x * 2.0 + uTime * 0.3) * 2.0);
        gl_FragColor = vec4(uColor * uI * edge * fall * dust, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(opts.from);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), opts.to.clone().sub(opts.from).normalize());
  mesh.renderOrder = 5;
  mesh.userData.volumetric = true;
  return mesh;
}

// ---------------------------------------------------------------- partículas ambientais (GPU)

export type AmbientKind = 'rain' | 'dust' | 'fireflies' | 'embers' | 'petals' | 'sand' | 'motes' | 'stream';

/**
 * Partículas ambientais animadas inteiramente na GPU (posição = f(tempo, semente)).
 * Zero custo de CPU por frame.
 */
export function ambientParticles(kind: AmbientKind, count: number, box: THREE.Box3, color: string, time: { value: number }, size = 1): THREE.Mesh {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  const seeds = new Float32Array(count * 4);
  const r = rng(count * 13 + kind.length);
  for (let i = 0; i < count; i++) { seeds[i * 4] = r(); seeds[i * 4 + 1] = r(); seeds[i * 4 + 2] = r(); seeds[i * 4 + 3] = r(); }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = count;
  const k = { rain: 0, dust: 1, fireflies: 2, embers: 3, petals: 4, sand: 5, motes: 6, stream: 7 }[kind];
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: kind === 'petals' || kind === 'sand' ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: { uTime: time, uMin: { value: box.min.clone() }, uMax: { value: box.max.clone() }, uColor: { value: new THREE.Color(color) }, uKind: { value: k }, uSize: { value: size } },
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime; uniform vec3 uMin; uniform vec3 uMax; uniform float uKind; uniform float uSize;
      varying vec2 vUv; varying float vA; varying float vSeed;
      void main(){
        vec3 sz = uMax - uMin;
        vec3 p = uMin + aSeed.xyz * sz;
        float t = uTime;
        float sc = 0.05; vec2 stretch = vec2(1.0);
        vA = 1.0;
        if (uKind < 0.5) { // chuva
          p.y = uMax.y - mod(aSeed.w * sz.y + t * (14.0 + aSeed.x * 6.0), sz.y);
          p.x += t * 1.5 - floor((p.x - uMin.x + t * 1.5) / sz.x) * sz.x * 0.0;
          sc = 0.018; stretch = vec2(1.0, 30.0); vA = 0.35;
        } else if (uKind < 1.5 || uKind > 5.5 && uKind < 6.5) { // poeira / motes
          p += vec3(sin(t * 0.3 + aSeed.w * 30.0), sin(t * 0.21 + aSeed.x * 20.0) * 0.6, cos(t * 0.25 + aSeed.y * 25.0)) * 0.6;
          sc = 0.025 + aSeed.w * 0.03; vA = 0.4 + 0.6 * sin(t + aSeed.w * 40.0) * 0.5 + 0.3;
        } else if (uKind < 2.5) { // vaga-lumes
          p += vec3(sin(t * 0.5 + aSeed.w * 30.0), sin(t * 0.7 + aSeed.x * 20.0) * 0.5, cos(t * 0.45 + aSeed.y * 25.0)) * 1.2;
          sc = 0.05; vA = pow(0.5 + 0.5 * sin(t * 2.5 + aSeed.w * 60.0), 4.0);
        } else if (uKind < 3.5) { // brasas
          p.y = uMin.y + mod(aSeed.w * sz.y + t * (0.6 + aSeed.x), sz.y);
          p.x += sin(t + aSeed.y * 10.0) * 0.5;
          sc = 0.035; vA = 1.0 - (p.y - uMin.y) / sz.y;
        } else if (uKind < 4.5) { // pétalas
          p.y = uMax.y - mod(aSeed.w * sz.y + t * (0.8 + aSeed.x * 0.5), sz.y);
          p.x += sin(t * 0.8 + aSeed.y * 10.0) * 1.5 + t * 0.4 - floor((t * 0.4) / sz.x) * 0.0;
          sc = 0.06; stretch = vec2(1.0, 0.6 + 0.4 * sin(t * 3.0 + aSeed.w * 20.0)); vA = 0.9;
        } else if (uKind < 5.5) { // areia
          p.x = uMin.x + mod(aSeed.x * sz.x + t * (3.0 + aSeed.w * 2.0), sz.x);
          p.y += sin(t * 2.0 + aSeed.w * 30.0) * 0.2;
          sc = 0.02; stretch = vec2(6.0, 1.0); vA = 0.25;
        } else { // fluxo espiral (vazio)
          float a = aSeed.x * 6.2831 + t * (0.2 + aSeed.w * 0.3);
          float rad = 6.0 + aSeed.y * 30.0;
          p = vec3(cos(a) * rad, uMin.y + aSeed.z * sz.y + sin(t * 0.3 + aSeed.w * 10.0) * 2.0, -20.0 + sin(a) * rad * 0.6);
          sc = 0.06; vA = 0.8;
        }
        sc *= uSize;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * sc * stretch;
        vUv = uv; vSeed = aSeed.w;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uKind; varying vec2 vUv; varying float vA; varying float vSeed;
      void main(){
        vec2 d = vUv - 0.5;
        float a = (1.0 - smoothstep( 0.0, 0.5, length(d)));
        if (uKind < 0.5) a = (1.0 - smoothstep( 0.0, 0.5, abs(d.x))) * (1.0 - smoothstep( 0.2, 0.5, abs(d.y)));
        vec3 c = uColor;
        if (uKind > 3.5 && uKind < 4.5) c *= 0.8 + vSeed * 0.4;
        gl_FragColor = vec4(c, a * vA);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.userData.ambient = { max: count };
  return mesh;
}
