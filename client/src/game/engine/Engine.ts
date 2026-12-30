import * as THREE from 'three';
import { PlanarReflector } from './PlanarReflector';
import { PostProcessing, type Grading, type SunShafts } from './PostProcessing';
import { TextureFactory } from './ProceduralTextures';
import {
  QUALITY_PRESETS, PerformanceMonitor, detectDevice, lowerLevel, recommendQuality,
  type DeviceInfo, type QualityLevel, type QualityPreset, type QualitySetting,
} from './Quality';
import { LAYER_DETAIL } from './PlanarReflector';

export interface GameScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  grading: Grading;
  sun?: SunShafts;
  reflector?: PlanarReflector;
  update(dt: number, time: number): void;
  resize?(w: number, h: number): void;
  onQuality?(q: QualityPreset): void;
  dispose(): void;
}

export interface EngineStats { fps: number; frameMs: number; level: QualityLevel; renderScale: number; drawCalls: number; triangles: number; gpu: string }

/**
 * Motor de renderização: um único contexto WebGL reutilizado por todas as telas
 * (importante para memória em celulares), loop, qualidade adaptativa e pós-processamento.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly textures: TextureFactory;
  readonly device: DeviceInfo;
  readonly post: PostProcessing;
  quality: QualityPreset;
  setting: QualitySetting = 'auto';
  renderScale = 1;
  private current: GameScene | null = null;
  private monitor = new PerformanceMonitor(60);
  private last = performance.now();
  private time = 0;
  private raf = 0;
  private running = false;
  private listeners = new Set<(s: EngineStats) => void>();
  private qualityListeners = new Set<(q: QualityPreset) => void>();
  private width = 1;
  private height = 1;
  /** desacelera o tempo (efeitos de câmera lenta são tratados pela simulação; isso é só para menus) */
  timeScale = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x050508, 1);
    this.device = detectDevice(this.renderer.getContext() as WebGL2RenderingContext);
    const forced = new URLSearchParams(location.search).get('q') as QualityLevel | null;
    const level = forced && QUALITY_PRESETS[forced] ? forced : recommendQuality(this.device);
    this.quality = QUALITY_PRESETS[level];
    this.renderScale = this.quality.renderScale;
    this.textures = new TextureFactory(this.renderer, this.quality.textureSize, this.quality.anisotropy);
    this.post = new PostProcessing(this.renderer, this.quality);
    this.applyRendererQuality();
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(canvas);
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    document.addEventListener('visibilitychange', () => { this.last = performance.now(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); });
    canvas.addEventListener('webglcontextrestored', () => this.start());
    this.resize();
  }

  get level(): QualityLevel { return this.quality.level; }

  onStats(fn: (s: EngineStats) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  onQuality(fn: (q: QualityPreset) => void): () => void { this.qualityListeners.add(fn); return () => this.qualityListeners.delete(fn); }

  setQualitySetting(s: QualitySetting): void {
    this.setting = s;
    const level = s === 'auto' ? recommendQuality(this.device) : s;
    this.setLevel(level);
  }

  private setLevel(level: QualityLevel): void {
    this.quality = QUALITY_PRESETS[level];
    this.renderScale = this.quality.renderScale;
    this.textures.maxSize = this.quality.textureSize;
    this.textures.anisotropy = this.quality.anisotropy;
    this.post.setQuality(this.quality);
    this.applyRendererQuality();
    this.resize();
    this.current?.onQuality?.(this.quality);
    if (this.current) this.refreshMaterials(this.current.scene);
    for (const l of this.qualityListeners) l(this.quality);
  }

  private applyRendererQuality(): void {
    const q = this.quality;
    const r = this.renderer;
    // r188 removeu PCFSoftShadowMap: a suavidade vem do raio do PCF (light.shadow.radius)
    r.shadowMap.enabled = q.shadows;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = q.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  }

  private refreshMaterials(scene: THREE.Scene): void {
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      (Array.isArray(m) ? m : [m]).forEach((x) => { x.needsUpdate = true; });
      const l = o as THREE.DirectionalLight;
      if (l.isDirectionalLight && l.castShadow) {
        l.shadow.mapSize.set(this.quality.shadowMapSize, this.quality.shadowMapSize);
        l.shadow.map?.dispose();
        l.shadow.map = null as unknown as THREE.WebGLRenderTarget;
      }
    });
  }

  setScene(s: GameScene | null): void {
    const prev = this.current;
    this.current = s;
    if (s) {
      s.camera.layers.enable(LAYER_DETAIL);
      s.onQuality?.(this.quality);
      this.resize();
    }
    prev?.dispose();
  }

  get scene(): GameScene | null { return this.current; }

  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.width = w;
    this.height = h;
    const pr = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio) * this.renderScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    const bw = Math.round(w * pr);
    const bh = Math.round(h * pr);
    this.post.setSize(bw, bh);
    if (this.current) {
      this.current.camera.aspect = w / h;
      this.current.camera.updateProjectionMatrix();
      this.current.reflector?.setSize(bw, bh);
      this.current.resize?.(w, h);
    }
  }

  get aspect(): number { return this.width / this.height; }
  get isPortrait(): boolean { return this.height > this.width; }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(tick);
      this.frame();
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private frame(): void {
    const now = performance.now();
    const rawDt = Math.min(100, now - this.last);
    this.last = now;
    if (document.hidden) return;
    const dt = (rawDt / 1000) * this.timeScale;
    this.time += dt;
    const s = this.current;
    if (!s) return;
    s.update(dt, this.time);
    this.renderScene(s);
    this.monitor.sample(rawDt, (dir) => this.adapt(dir));
    if (this.listeners.size) {
      const info = this.renderer.info.render;
      const st: EngineStats = { fps: this.monitor.fps, frameMs: this.monitor.frameMs, level: this.quality.level, renderScale: this.renderScale, drawCalls: info.calls, triangles: info.triangles, gpu: this.device.gpu };
      for (const l of this.listeners) l(st);
    }
  }

  private renderScene(s: GameScene): void {
    const r = this.renderer;
    if (s.reflector) {
      s.reflector.enabled = this.quality.reflections;
      s.reflector.reflectAll = this.quality.reflectAll;
      if (s.reflector.enabled) s.reflector.update(r, s.scene, s.camera);
      // reflexos contidos por padrão (o chão espelhado exagerado atrapalha a leitura dos lutadores)
      s.reflector.uniforms.uReflStrength.value = s.reflector.enabled ? (s.reflector.mesh.userData.reflStrength ?? 1) * 0.55 : 0;
    }
    if (this.quality.shadows) r.shadowMap.needsUpdate = true;
    if (this.quality.post) {
      this.post.render(s.scene, s.camera, s.grading, this.time, s.sun);
    } else {
      r.toneMappingExposure = s.grading.exposure;
      r.setRenderTarget(null);
      r.render(s.scene, s.camera);
    }
  }

  /** Resolução dinâmica: primeiro reduz a escala, depois o preset (somente em modo automático). */
  private adapt(dir: -1 | 1): void {
    if (dir < 0) {
      if (this.renderScale > 0.62) {
        this.renderScale = Math.max(0.6, this.renderScale - 0.1);
        this.resize();
      } else if (this.setting === 'auto' && this.quality.level !== 'baixa') {
        this.setLevel(lowerLevel(this.quality.level));
        this.renderScale = Math.max(0.7, this.quality.renderScale - 0.1);
        this.resize();
      }
    } else if (this.renderScale < this.quality.renderScale) {
      this.renderScale = Math.min(this.quality.renderScale, this.renderScale + 0.05);
      this.resize();
    }
  }

  /** Compila shaders antecipadamente para evitar travadas no primeiro frame de luta. */
  async warmup(s: GameScene): Promise<void> {
    try { await this.renderer.compileAsync(s.scene, s.camera); } catch { this.renderer.compile(s.scene, s.camera); }
  }
}
