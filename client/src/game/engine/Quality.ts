/**
 * Qualidade gráfica adaptativa: presets, detecção do dispositivo e monitor de desempenho
 * que reduz a resolução de renderização (e depois o preset) quando o FPS cai.
 */
export type QualityLevel = 'baixa' | 'media' | 'alta' | 'ultra';
export type QualitySetting = QualityLevel | 'auto';

export interface QualityPreset {
  level: QualityLevel;
  maxPixelRatio: number;
  renderScale: number;
  shadows: boolean;
  shadowMapSize: number;
  softShadows: boolean;
  post: boolean;
  bloom: boolean;
  bloomHalfRes: boolean;
  godRays: boolean;
  godSamples: number;
  fxaa: boolean;
  msaa: number;
  reflections: boolean;
  reflectionScale: number;
  /** reflete também cenário instanciado pesado */
  reflectAll: boolean;
  particles: number;
  instances: number;
  textureSize: number;
  anisotropy: number;
  outlines: boolean;
  volumetric: boolean;
  chromatic: boolean;
  grain: boolean;
  drawDistance: number;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  baixa: {
    level: 'baixa', maxPixelRatio: 1, renderScale: 0.8, shadows: false, shadowMapSize: 512, softShadows: false,
    post: false, bloom: false, bloomHalfRes: true, godRays: false, godSamples: 0, fxaa: false, msaa: 0,
    reflections: false, reflectionScale: 0, reflectAll: false, particles: 0.35, instances: 0.3, textureSize: 256,
    anisotropy: 1, outlines: true, volumetric: true, chromatic: false, grain: false, drawDistance: 60,
  },
  media: {
    level: 'media', maxPixelRatio: 1.5, renderScale: 0.9, shadows: true, shadowMapSize: 1024, softShadows: false,
    post: true, bloom: true, bloomHalfRes: true, godRays: false, godSamples: 0, fxaa: true, msaa: 0,
    reflections: true, reflectionScale: 0.3, reflectAll: false, particles: 0.6, instances: 0.6, textureSize: 512,
    anisotropy: 4, outlines: true, volumetric: true, chromatic: false, grain: false, drawDistance: 90,
  },
  alta: {
    level: 'alta', maxPixelRatio: 2, renderScale: 1, shadows: true, shadowMapSize: 2048, softShadows: true,
    post: true, bloom: true, bloomHalfRes: false, godRays: true, godSamples: 48, fxaa: true, msaa: 0,
    reflections: true, reflectionScale: 0.5, reflectAll: true, particles: 1, instances: 1, textureSize: 1024,
    anisotropy: 8, outlines: true, volumetric: true, chromatic: true, grain: true, drawDistance: 140,
  },
  ultra: {
    level: 'ultra', maxPixelRatio: 2.5, renderScale: 1, shadows: true, shadowMapSize: 4096, softShadows: true,
    post: true, bloom: true, bloomHalfRes: false, godRays: true, godSamples: 72, fxaa: false, msaa: 4,
    reflections: true, reflectionScale: 0.75, reflectAll: true, particles: 1.4, instances: 1.5, textureSize: 2048,
    anisotropy: 16, outlines: true, volumetric: true, chromatic: true, grain: true, drawDistance: 200,
  },
};

const ORDER: QualityLevel[] = ['baixa', 'media', 'alta', 'ultra'];

export interface DeviceInfo {
  mobile: boolean;
  gpu: string;
  memory: number;
  cores: number;
  software: boolean;
}

export function detectDevice(gl: WebGL2RenderingContext | null): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  let gpu = 'desconhecida';
  if (gl) {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  }
  return {
    mobile, gpu,
    memory: nav.deviceMemory ?? 4,
    cores: navigator.hardwareConcurrency ?? 4,
    software: /SwiftShader|llvmpipe|Software|Basic Render/i.test(gpu),
  };
}

export function recommendQuality(d: DeviceInfo): QualityLevel {
  if (d.software) return 'baixa';
  if (d.mobile) {
    if (d.memory <= 3 || d.cores <= 4) return 'baixa';
    if (/Apple GPU|Adreno \(TM\) (7[3-9]\d|8\d\d)|Mali-G7[1-9]|Immortalis/i.test(d.gpu)) return 'alta';
    return 'media';
  }
  if (/NVIDIA|GeForce|RTX|Radeon RX|AMD Radeon Pro|Apple M[2-9]/i.test(d.gpu)) return 'ultra';
  if (/Apple M1|Iris Xe|Radeon/i.test(d.gpu)) return 'alta';
  if (/Intel|UHD|HD Graphics/i.test(d.gpu)) return 'media';
  return 'alta';
}

/**
 * Monitor de desempenho: mede o FPS em janelas de 1,5 s e ajusta a resolução dinâmica.
 * Se a resolução já estiver no mínimo e o modo for automático, rebaixa o preset.
 */
export class PerformanceMonitor {
  fps = 60;
  frameMs = 16.7;
  private acc = 0;
  private frames = 0;
  private lowStreak = 0;
  private highTime = 0;
  constructor(private target = 60) {}

  sample(dtMs: number, onAdjust: (dir: -1 | 1) => void): void {
    this.acc += dtMs;
    this.frames++;
    if (this.acc < 1500) return;
    this.fps = (this.frames * 1000) / this.acc;
    this.frameMs = this.acc / this.frames;
    const lowLimit = this.target * 0.82;
    if (this.fps < lowLimit) {
      this.lowStreak++;
      this.highTime = 0;
      if (this.lowStreak >= 2) { this.lowStreak = 0; onAdjust(-1); }
    } else if (this.fps > this.target * 0.97) {
      this.lowStreak = 0;
      this.highTime += this.acc;
      if (this.highTime > 12000) { this.highTime = 0; onAdjust(1); }
    } else {
      this.lowStreak = 0;
    }
    this.acc = 0;
    this.frames = 0;
  }
}

export function lowerLevel(l: QualityLevel): QualityLevel {
  return ORDER[Math.max(0, ORDER.indexOf(l) - 1)];
}
