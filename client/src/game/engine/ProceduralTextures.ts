import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Gerador de texturas PBR procedurais na GPU.
 * Cada material produz mapas de albedo, normal, ORM (oclusão/rugosidade/metal) e emissivo,
 * todos tileáveis e com mipmaps. Nenhum arquivo de imagem externo é necessário.
 */
export const TEX = {
  WET_ASPHALT: 0, STONE_TILES: 1, HEX_PANEL: 2, FOREST_GROUND: 3, SANDSTONE: 4, OBSIDIAN: 5,
  METAL_PANEL: 6, FABRIC: 7, BARK: 8, MARBLE: 9, LEATHER: 10, WINDOWS: 11, ROCK: 12, PLASTER: 13,
} as const;
export type TexType = (typeof TEX)[keyof typeof TEX];

export interface PBRSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  orm: THREE.Texture;
  emissiveMap: THREE.Texture;
}

const FRAG = /* glsl */ `
precision highp float;
precision highp int;
uniform int uType;
uniform int uOut;
uniform float uSeed;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uTexel;
in vec2 vUv;
out highp vec4 outColor;

uint hashu(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v.x ^ v.y ^ v.z;
}
float h21(vec2 p, float per) {
  vec2 q = mod(p, per);
  return float(hashu(uvec3(uvec2(ivec2(q) + 4096), uint(uSeed * 1000.0)))) / 4294967295.0;
}
vec2 h22(vec2 p, float per) {
  vec2 q = mod(p, per);
  uint a = hashu(uvec3(uvec2(ivec2(q) + 4096), uint(uSeed * 1000.0)));
  uint b = hashu(uvec3(uvec2(ivec2(q) + 9000), uint(uSeed * 777.0) + 3u));
  return vec2(float(a), float(b)) / 4294967295.0;
}
// ruído de gradiente tileável com período per
float gnoise(vec2 p, float per) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(h22(i, per) * 2.0 - 1.0, f);
  float b = dot(h22(i + vec2(1, 0), per) * 2.0 - 1.0, f - vec2(1, 0));
  float c = dot(h22(i + vec2(0, 1), per) * 2.0 - 1.0, f - vec2(0, 1));
  float d = dot(h22(i + vec2(1, 1), per) * 2.0 - 1.0, f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.5 + 0.5;
}
float fbm(vec2 uv, float per, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; s += gnoise(uv * per, per) * a; n += a; a *= 0.5; per *= 2.0; }
  return s / n;
}
float ridged(vec2 uv, float per, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; s += (1.0 - abs(gnoise(uv * per, per) * 2.0 - 1.0)) * a; n += a; a *= 0.5; per *= 2.0; }
  return s / n;
}
// voronoi tileável: x = dist mais próxima, y = borda (F2-F1), z = id
vec3 voronoi(vec2 uv, float per) {
  vec2 p = uv * per; vec2 i = floor(p); vec2 f = fract(p);
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 o = h22(i + g, per);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(i + g + 17.0, per); } else if (d < d2) { d2 = d; }
  }
  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}
// distância à borda de um hexágono (grade tileável)
vec3 hexgrid(vec2 uv, float n) {
  vec2 p = uv * vec2(n, n * 1.1547);
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 c = p - g;
  vec2 ag = abs(g);
  float edge = 0.5 - max(dot(ag, normalize(vec2(1.0, 1.7320508))), ag.x);
  return vec3(edge, h21(floor(c * 2.0), 4096.0), 0.0);
}

struct Surf { float h; vec3 alb; float ao; float rough; float metal; vec3 emi; };

Surf surf(vec2 uv) {
  Surf s; s.h = 0.5; s.alb = uA; s.ao = 1.0; s.rough = 0.8; s.metal = 0.0; s.emi = vec3(0.0);
  if (uType == 0) { // asfalto molhado / concreto de cobertura
    float grain = fbm(uv, 64.0, 3);
    float big = fbm(uv + 3.1, 4.0, 4);
    float cracks = (1.0 - smoothstep( 0.0, 0.035, voronoi(uv, 6.0).y)) * smoothstep(0.45, 0.65, fbm(uv, 8.0, 3));
    float puddle = smoothstep(0.52, 0.6, big);
    s.h = grain * 0.6 + big * 0.4 - cracks * 0.5 - puddle * 0.25;
    s.alb = mix(uA, uB, grain * 0.6 + big * 0.4) * (1.0 - cracks * 0.6) * mix(1.0, 0.55, puddle);
    s.rough = mix(mix(0.62, 0.85, grain), 0.04, puddle);
    s.ao = 1.0 - cracks * 0.6;
  } else if (uType == 1) { // ladrilhos de pedra
    vec2 g = uv * vec2(4.0, 4.0);
    float row = floor(g.y);
    g.x += mod(row, 2.0) * 0.5;
    vec2 cell = floor(g); vec2 f = fract(g);
    float id = h21(cell, 4.0);
    float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    float wear = fbm(uv + id, 16.0, 4);
    float grout = smoothstep(0.03, 0.06 + wear * 0.03, e);
    float chips = smoothstep(0.62, 0.7, fbm(uv * 1.3, 24.0, 3)) * (1.0 - grout * 0.5);
    s.h = grout * (0.75 + wear * 0.25) - chips * 0.2;
    vec3 tint = mix(uA, uB, id) * (0.85 + wear * 0.3);
    s.alb = mix(uC * 0.6, tint, grout);
    s.rough = mix(0.95, 0.7 + wear * 0.2, grout);
    s.ao = mix(0.55, 1.0, grout);
  } else if (uType == 2) { // painéis hexagonais tecnológicos
    vec3 hx = hexgrid(uv, 6.0);
    float seam = smoothstep(0.02, 0.05, hx.x);
    float line = (1.0 - smoothstep( 0.02, 0.045, abs(hx.x - 0.07)));
    float scratch = ridged(uv, 32.0, 3);
    s.h = seam * 0.8 + scratch * 0.05;
    s.alb = mix(uA * 0.4, mix(uA, uB, hx.y * 0.5), seam) * (0.9 + scratch * 0.1);
    s.metal = 0.75;
    s.rough = 0.28 + scratch * 0.25 + (1.0 - seam) * 0.3;
    s.emi = uC * line * (0.4 + step(0.86, hx.y) * 2.0);
    s.ao = mix(0.6, 1.0, seam);
  } else if (uType == 3) { // solo de floresta
    float n = fbm(uv, 8.0, 5);
    vec3 v = voronoi(uv, 18.0);
    float leaves = (1.0 - smoothstep( 0.2, 0.35, v.x)) * step(0.55, v.z);
    float moss = smoothstep(0.45, 0.62, fbm(uv + 7.0, 4.0, 4));
    s.h = n * 0.6 + leaves * 0.35;
    s.alb = mix(mix(uB, uA, moss), uC * (0.7 + v.z * 0.6), leaves);
    s.rough = mix(0.92, 0.75, leaves);
    s.ao = 0.7 + n * 0.3;
  } else if (uType == 4) { // arenito com estratos e ondulações
    float strata = sin((uv.y + fbm(uv, 4.0, 4) * 0.25) * 6.2831 * 8.0) * 0.5 + 0.5;
    float ripple = sin((uv.x * 0.6 + uv.y + fbm(uv, 8.0, 2) * 0.2) * 6.2831 * 24.0) * 0.5 + 0.5;
    float ero = fbm(uv, 16.0, 5);
    s.h = strata * 0.3 + ripple * 0.15 + ero * 0.55;
    s.alb = mix(uA, uB, strata * 0.6 + ero * 0.4);
    s.rough = 0.88;
    s.ao = 0.75 + ero * 0.25;
  } else if (uType == 5) { // obsidiana com veios de vazio
    vec3 v = voronoi(uv, 7.0);
    float facet = v.x;
    float vein = pow(ridged(uv, 3.0, 5), 6.0);
    s.h = 1.0 - facet * 0.7 - vein * 0.2;
    s.alb = mix(uA, uB, v.z * 0.4) * (0.6 + facet * 0.4);
    s.rough = 0.08 + v.y * 0.2;
    s.metal = 0.2;
    s.emi = uC * smoothstep(0.55, 0.95, vein) * 3.0;
    s.ao = 1.0 - (1.0 - smoothstep( 0.0, 0.05, v.y)) * 0.4;
  } else if (uType == 6) { // painéis metálicos
    vec2 g = uv * vec2(4.0, 8.0);
    vec2 cell = floor(g); vec2 f = fract(g);
    float id = h21(cell, 8.0);
    float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    float seam = smoothstep(0.015, 0.04, e);
    vec2 rv = abs(f - vec2(0.08, 0.1));
    float rivet = (1.0 - smoothstep( 0.02, 0.035, length((fract(g * vec2(1.0, 1.0)) - vec2(0.08, 0.12)) * vec2(1.0, 2.0))));
    float scr = ridged(uv + id, 40.0, 2);
    s.h = seam * 0.7 + rivet * 0.25;
    s.alb = mix(uA, uB, id * 0.6) * (0.85 + scr * 0.15);
    s.metal = 0.9;
    s.rough = 0.25 + id * 0.3 + scr * 0.2;
    s.ao = mix(0.5, 1.0, seam);
    s.alb += rv.x * 0.0;
  } else if (uType == 7) { // trama de tecido (detalhe para roupas)
    vec2 w = uv * 160.0;
    float wx = sin(w.x * 3.14159) * 0.5 + 0.5;
    float wy = sin(w.y * 3.14159) * 0.5 + 0.5;
    float over = step(0.5, fract((floor(w.x) + floor(w.y)) * 0.5));
    s.h = mix(wx, wy, over) * 0.8 + fbm(uv, 64.0, 2) * 0.2;
    s.alb = vec3(0.92 + s.h * 0.08);
    s.rough = 0.85;
  } else if (uType == 8) { // casca de árvore
    vec2 st = uv * vec2(1.0, 0.25);
    float r = ridged(vec2(st.x * 3.0, st.y), 6.0, 5);
    float n = fbm(uv, 16.0, 3);
    s.h = r * 0.8 + n * 0.2;
    s.alb = mix(uB, uA, r) * (0.8 + n * 0.3);
    s.rough = 0.95;
    s.ao = 0.5 + r * 0.5;
  } else if (uType == 9) { // mármore
    float n = fbm(uv, 4.0, 6);
    float vein = pow(1.0 - abs(sin((uv.x + uv.y * 0.6 + n * 1.6) * 6.2831 * 3.0)), 12.0);
    s.h = 0.5 + n * 0.1 - vein * 0.05;
    s.alb = mix(uA, uB, vein * 0.8 + n * 0.15);
    s.rough = 0.18 + n * 0.12;
    s.ao = 1.0;
  } else if (uType == 10) { // couro
    vec3 v = voronoi(uv, 48.0);
    s.h = smoothstep(0.0, 0.08, v.y) * 0.8 + fbm(uv, 32.0, 2) * 0.2;
    s.alb = vec3(0.9 + s.h * 0.1);
    s.rough = 0.55;
  } else if (uType == 11) { // fachada com janelas (prédios)
    vec2 g = uv * vec2(8.0, 16.0);
    vec2 cell = floor(g); vec2 f = fract(g);
    float id = h21(cell, 16.0);
    float win = step(0.12, f.x) * step(f.x, 0.88) * step(0.18, f.y) * step(f.y, 0.82);
    float lit = step(0.55, id) * win;
    s.h = 1.0 - win * 0.4;
    s.alb = mix(uA, uA * 0.3, win);
    s.rough = mix(0.7, 0.08, win);
    s.metal = win * 0.5;
    s.emi = lit * mix(uB, uC, h21(cell + 3.0, 16.0)) * (0.6 + id * 1.4);
  } else if (uType == 12) { // rocha
    float r = ridged(uv, 4.0, 6);
    float n = fbm(uv, 8.0, 4);
    s.h = r * 0.7 + n * 0.3;
    s.alb = mix(uB, uA, r) * (0.8 + n * 0.3);
    s.rough = 0.9;
    s.ao = 0.6 + r * 0.4;
  } else { // reboco / estuque
    float n = fbm(uv, 12.0, 5);
    s.h = n;
    s.alb = mix(uA, uB, n);
    s.rough = 0.9;
  }
  return s;
}

void main() {
  Surf s = surf(vUv);
  if (uOut == 0) {
    outColor = vec4(clamp(s.alb, 0.0, 1.0), 1.0);
  } else if (uOut == 1) {
    float hx = surf(vUv + vec2(uTexel, 0.0)).h;
    float hy = surf(vUv + vec2(0.0, uTexel)).h;
    float strength = uType == 7 || uType == 10 ? 3.0 : 6.0;
    vec3 n = normalize(vec3((s.h - hx) * strength, (s.h - hy) * strength, 1.0));
    outColor = vec4(n * 0.5 + 0.5, 1.0);
  } else if (uOut == 2) {
    outColor = vec4(s.ao, clamp(s.rough, 0.02, 1.0), s.metal, 1.0);
  } else {
    outColor = vec4(s.emi, 1.0);
  }
}
`;

const VERT = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export class TextureFactory {
  private quad: FullScreenQuad;
  private mat: THREE.ShaderMaterial;
  private cache = new Map<string, PBRSet>();
  private targets: THREE.WebGLRenderTarget[] = [];

  constructor(private renderer: THREE.WebGLRenderer, public maxSize = 1024, public anisotropy = 8) {
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uType: { value: 0 }, uOut: { value: 0 }, uSeed: { value: 1 },
        uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() },
        uTexel: { value: 1 / 512 },
      },
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  /** Gera (ou reutiliza) um conjunto PBR. Cores em sRGB hex. */
  get(type: TexType, colors: [string, string, string], seed = 1, size = 1024): PBRSet {
    const sz = Math.min(size, this.maxSize);
    const key = `${type}|${colors.join(',')}|${seed}|${sz}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const u = this.mat.uniforms;
    u.uType.value = type;
    u.uSeed.value = seed;
    (u.uA.value as THREE.Color).set(colors[0]);
    (u.uB.value as THREE.Color).set(colors[1]);
    (u.uC.value as THREE.Color).set(colors[2]);
    u.uTexel.value = 1 / sz;
    const make = (out: number, srgb: boolean) => {
      const rt = new THREE.WebGLRenderTarget(sz, sz, {
        type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false,
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: this.anisotropy,
        colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
      });
      u.uOut.value = out;
      const prev = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(rt);
      this.quad.render(this.renderer);
      this.renderer.setRenderTarget(prev);
      this.targets.push(rt);
      return rt.texture;
    };
    const set: PBRSet = { map: make(0, true), normalMap: make(1, false), orm: make(2, false), emissiveMap: make(3, true) };
    this.cache.set(key, set);
    return set;
  }

  /**
   * Aplica um conjunto em um MeshStandardMaterial. Texturas de render target não podem ser clonadas,
   * então a repetição é feita escalando as UVs da geometria (ver repeatUV).
   */
  apply(mat: THREE.MeshStandardMaterial, set: PBRSet, opts: { emissive?: boolean; normalScale?: number; emissiveColor?: THREE.ColorRepresentation } = {}): void {
    mat.map = set.map;
    mat.normalMap = set.normalMap;
    mat.normalScale.setScalar(opts.normalScale ?? 1);
    mat.aoMap = set.orm;
    mat.roughnessMap = set.orm;
    mat.metalnessMap = set.orm;
    mat.roughness = 1;
    mat.metalness = 1;
    if (opts.emissive) {
      mat.emissiveMap = set.emissiveMap;
      mat.emissive = new THREE.Color(opts.emissiveColor ?? 0xffffff);
    }
    mat.needsUpdate = true;
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
    this.targets = [];
    this.cache.clear();
    this.mat.dispose();
    this.quad.dispose();
  }
}

/** Multiplica as UVs de uma geometria (repetição de textura sem clonar texturas). */
export function repeatUV(geo: THREE.BufferGeometry, rx: number, ry = rx): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * ry);
  uv.needsUpdate = true;
  return geo;
}
