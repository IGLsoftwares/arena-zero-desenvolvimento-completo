import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import type { QualityPreset } from './Quality';

/** Parâmetros de color grading por cena (e modulados por eventos de combate). */
export interface Grading {
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  lift: THREE.Vector3;
  gamma: THREE.Vector3;
  gain: THREE.Vector3;
  vignette: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  /** efeitos momentâneos */
  flash: number;
  chromatic: number;
  desaturate: number;
  darken: number;
}

export function defaultGrading(): Grading {
  return {
    exposure: 1, contrast: 1.05, saturation: 1.08, temperature: 0, tint: 0,
    lift: new THREE.Vector3(0, 0, 0), gamma: new THREE.Vector3(1, 1, 1), gain: new THREE.Vector3(1, 1, 1),
    vignette: 0.35, bloomStrength: 0.85, bloomRadius: 0.55, bloomThreshold: 1.0,
    flash: 0, chromatic: 0, desaturate: 0, darken: 0,
  };
}

export interface SunShafts {
  position: THREE.Vector3;
  color: THREE.Color;
  strength: number;
}

const BLOOM_PREFILTER_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float luminosityThreshold;
uniform float smoothWidth;
uniform vec3 defaultColor;
uniform float defaultOpacity;
varying vec2 vUv;
void main() {
  vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(16.0));
  float l = max(c.r, max(c.g, c.b));
  float knee = max(luminosityThreshold * 0.5, 1e-4);
  float soft = clamp(l - luminosityThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee);
  float contrib = max(soft, l - luminosityThreshold) / max(l, 1e-4);
  // teto do excesso: um ponto muito brilhante gera halo, não um clarão na tela inteira
  vec3 o = c * contrib;
  float ol = max(o.r, max(o.g, o.b));
  o *= min(1.0, 4.0 / max(ol, 1e-4));
  gl_FragColor = vec4(o, 1.0);
}`;

const GOD_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uSun;
uniform float uSamples;
uniform float uDensity;
uniform float uDecay;
varying vec2 vUv;
void main() {
  vec2 delta = (vUv - uSun) * uDensity / uSamples;
  vec2 uv = vUv;
  float illum = 1.0;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 96; i++) {
    if (float(i) >= uSamples) break;
    float d = texture2D(tDepth, uv).r;
    float sky = step(0.99995, d);
    // céu HDR limitado: a contribuição cresce com o excesso de brilho, mas com teto
    vec3 c = min(texture2D(tColor, uv).rgb, vec3(3.0));
    float lum = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)) - 0.4, 0.0, 1.5);
    acc += c * lum * sky * illum;
    illum *= uDecay;
    uv -= delta;
  }
  gl_FragColor = vec4(acc / uSamples, 1.0);
}`;

const GRADE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tGod;
uniform float uGod;
uniform vec3 uGodColor;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uTemp;
uniform float uTint;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform float uVignette;
uniform float uFlash;
uniform float uChromatic;
uniform float uDesat;
uniform float uDarken;
uniform float uGrain;
uniform float uTime;
uniform vec2 uRes;
varying vec2 vUv;

vec3 aces(vec3 x) {
  // ACES fitted (Stephen Hill)
  const mat3 m1 = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 m2 = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  vec3 v = m1 * x;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(m2 * (a / b), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 uv = vUv;
  vec2 dir = uv - 0.5;
  vec3 col;
  if (uChromatic > 0.0001) {
    vec2 off = dir * uChromatic * 0.025;
    col = vec3(texture2D(tScene, uv + off).r, texture2D(tScene, uv).g, texture2D(tScene, uv - off).b);
  } else {
    col = texture2D(tScene, uv).rgb;
  }
  col += texture2D(tGod, uv).rgb * uGodColor * uGod;
  col *= uExposure * (1.0 - uDarken * 0.75);
  // balanço de branco simples (temperatura/tonalidade)
  col *= vec3(1.0 + uTemp * 0.1, 1.0 + uTint * 0.05, 1.0 - uTemp * 0.1);
  col = aces(col);
  // lift / gamma / gain
  col = uGain * (col + uLift * (1.0 - col));
  col = pow(max(col, vec3(0.0)), 1.0 / max(uGamma, vec3(0.01)));
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSaturation * (1.0 - uDesat));
  col = (col - 0.5) * uContrast + 0.5;
  float vig = (1.0 - smoothstep( 0.2, 0.85, length(dir * vec2(uRes.x / uRes.y, 1.0)) * (0.7 + uVignette)));
  col *= mix(1.0, vig, uVignette + uDarken * 0.5);
  col = mix(col, vec3(1.0), clamp(uFlash, 0.0, 1.0));
  col = clamp(col, 0.0, 1.0);
  col = toSRGB(col);
  if (uGrain > 0.0) col += (hash(uv * uRes + fract(uTime) * 100.0) - 0.5) * uGrain;
  gl_FragColor = vec4(col, 1.0);
}`;

const SIMPLE_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Pipeline de pós-processamento HDR:
 * cena (HalfFloat + profundidade) → bloom emissivo → raios de luz volumétricos (screen-space)
 * → color grading com ACES → FXAA.
 */
export class PostProcessing {
  private sceneRT: THREE.WebGLRenderTarget;
  private godRT: THREE.WebGLRenderTarget;
  private ldrRT: THREE.WebGLRenderTarget;
  private bloom: UnrealBloomPass;
  private godQuad: FullScreenQuad;
  private gradeQuad: FullScreenQuad;
  private fxaaQuad: FullScreenQuad;
  private godMat: THREE.ShaderMaterial;
  private gradeMat: THREE.ShaderMaterial;
  private fxaaMat: THREE.ShaderMaterial;
  private black: THREE.Texture;
  private w = 1;
  private h = 1;
  private tmp = new THREE.Vector3();
  q: QualityPreset;

  constructor(private renderer: THREE.WebGLRenderer, q: QualityPreset) {
    this.q = q;
    const depth = new THREE.DepthTexture(1, 1);
    depth.type = THREE.UnsignedIntType;
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q.msaa, depthTexture: depth, depthBuffer: true });
    this.godRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.ldrRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.55, 1.0);
    // Filtro de brilho com joelho suave: só o EXCESSO acima do limiar alimenta o bloom
    // (o filtro padrão passa a cor inteira, e áreas claras grandes viravam uma parede branca),
    // com teto anti-"firefly" para pixels HDR extremos.
    this.bloom.materialHighPassFilter.fragmentShader = BLOOM_PREFILTER_FRAG;
    this.bloom.materialHighPassFilter.needsUpdate = true;
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.black.needsUpdate = true;

    this.godMat = new THREE.ShaderMaterial({
      vertexShader: SIMPLE_VERT, fragmentShader: GOD_FRAG, depthTest: false, depthWrite: false,
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.8) }, uSamples: { value: 48 }, uDensity: { value: 0.9 }, uDecay: { value: 0.965 } },
    });
    this.gradeMat = new THREE.ShaderMaterial({
      vertexShader: SIMPLE_VERT, fragmentShader: GRADE_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: null }, tGod: { value: this.black }, uGod: { value: 0 }, uGodColor: { value: new THREE.Color(1, 0.9, 0.7) },
        uExposure: { value: 1 }, uContrast: { value: 1 }, uSaturation: { value: 1 }, uTemp: { value: 0 }, uTint: { value: 0 },
        uLift: { value: new THREE.Vector3() }, uGamma: { value: new THREE.Vector3(1, 1, 1) }, uGain: { value: new THREE.Vector3(1, 1, 1) },
        uVignette: { value: 0.3 }, uFlash: { value: 0 }, uChromatic: { value: 0 }, uDesat: { value: 0 }, uDarken: { value: 0 },
        uGrain: { value: 0 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
      },
    });
    this.fxaaMat = new THREE.ShaderMaterial({ ...FXAAShader, uniforms: THREE.UniformsUtils.clone(FXAAShader.uniforms), depthTest: false, depthWrite: false });
    this.godQuad = new FullScreenQuad(this.godMat);
    this.gradeQuad = new FullScreenQuad(this.gradeMat);
    this.fxaaQuad = new FullScreenQuad(this.fxaaMat);
  }

  setQuality(q: QualityPreset): void {
    this.q = q;
    if (this.sceneRT.samples !== q.msaa) {
      this.sceneRT.dispose();
      const depth = new THREE.DepthTexture(this.w, this.h);
      depth.type = THREE.UnsignedIntType;
      this.sceneRT = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples: q.msaa, depthTexture: depth, depthBuffer: true });
    }
    this.setSize(this.w, this.h);
  }

  setSize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.sceneRT.setSize(this.w, this.h);
    this.ldrRT.setSize(this.w, this.h);
    this.godRT.setSize(Math.max(1, this.w >> 1), Math.max(1, this.h >> 1));
    const bs = this.q.bloomHalfRes ? 0.5 : 1;
    this.bloom.setSize(Math.round(this.w * bs), Math.round(this.h * bs));
    (this.gradeMat.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    (this.fxaaMat.uniforms.resolution.value as THREE.Vector2).set(1 / this.w, 1 / this.h);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, g: Grading, time: number, sun?: SunShafts): void {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    if (this.q.bloom) {
      this.bloom.strength = g.bloomStrength;
      this.bloom.radius = g.bloomRadius;
      this.bloom.threshold = g.bloomThreshold;
      this.bloom.render(r, this.sceneRT, this.sceneRT, 0, false);
    }

    const gu = this.gradeMat.uniforms;
    gu.tGod.value = this.black;
    gu.uGod.value = 0;
    if (this.q.godRays && sun && sun.strength > 0) {
      this.tmp.copy(sun.position).project(camera);
      const onScreen = this.tmp.z < 1 && Math.abs(this.tmp.x) < 1.6 && Math.abs(this.tmp.y) < 1.6;
      if (onScreen) {
        const u = this.godMat.uniforms;
        u.tColor.value = this.sceneRT.texture;
        u.tDepth.value = this.sceneRT.depthTexture;
        (u.uSun.value as THREE.Vector2).set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
        u.uSamples.value = this.q.godSamples;
        r.setRenderTarget(this.godRT);
        this.godQuad.render(r);
        gu.tGod.value = this.godRT.texture;
        gu.uGod.value = sun.strength;
        (gu.uGodColor.value as THREE.Color).copy(sun.color);
      }
    }

    gu.tScene.value = this.sceneRT.texture;
    gu.uExposure.value = g.exposure;
    gu.uContrast.value = g.contrast;
    gu.uSaturation.value = g.saturation;
    gu.uTemp.value = g.temperature;
    gu.uTint.value = g.tint;
    (gu.uLift.value as THREE.Vector3).copy(g.lift);
    (gu.uGamma.value as THREE.Vector3).copy(g.gamma);
    (gu.uGain.value as THREE.Vector3).copy(g.gain);
    gu.uVignette.value = g.vignette;
    gu.uFlash.value = g.flash;
    gu.uChromatic.value = this.q.chromatic ? g.chromatic : 0;
    gu.uDesat.value = g.desaturate;
    gu.uDarken.value = g.darken;
    gu.uGrain.value = this.q.grain ? 0.035 : 0;
    gu.uTime.value = time;

    if (this.q.fxaa) {
      r.setRenderTarget(this.ldrRT);
      this.gradeQuad.render(r);
      this.fxaaMat.uniforms.tDiffuse.value = this.ldrRT.texture;
      r.setRenderTarget(null);
      this.fxaaQuad.render(r);
    } else {
      r.setRenderTarget(null);
      this.gradeQuad.render(r);
    }
  }

  dispose(): void {
    this.sceneRT.dispose(); this.godRT.dispose(); this.ldrRT.dispose();
    this.bloom.dispose(); this.godQuad.dispose(); this.gradeQuad.dispose(); this.fxaaQuad.dispose();
  }
}
