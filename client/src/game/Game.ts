import * as THREE from 'three';
import { ROSTER, applySkin, type AppearanceConfig, type ClassId } from '@arena-zero/shared';
import { audio } from './audio/AudioEngine';
import { InputManager } from './controls/InputManager';
import { Engine } from './engine/Engine';
import { CharacterModel } from './characters/CharacterModel';
import { preloadModel } from './characters/ModelLibrary';
import { compile, STANCES } from './animations/poses';
import type { MatchController } from './match/MatchController';
import { FightScene, type FightCallbacks } from './scenes/FightScene';
import { HudBus } from './scenes/hud';
import { ShowcaseScene, type ShowcaseEntry } from './scenes/ShowcaseScene';
import type { Settings } from '../services/settings';

/**
 * Fachada do jogo usada pela interface React: um motor, uma entrada, uma cena ativa por vez.
 */
export class Game {
  readonly engine: Engine;
  readonly input: InputManager;
  readonly hud = new HudBus();
  settings: Settings;
  portraits: Record<string, string> = {};
  private showcase: ShowcaseScene | null = null;
  private fight: FightScene | null = null;

  constructor(canvas: HTMLCanvasElement, settings: Settings) {
    this.settings = settings;
    this.engine = new Engine(canvas);
    this.input = new InputManager(settings.controls);
    this.applySettings(settings);
    this.engine.start();
    this.engine.onStats((s) => { if (this.fight) this.fight.fps = Math.round(s.fps); });
  }

  applySettings(s: Settings): void {
    this.settings = s;
    this.input.settings = s.controls;
    audio.setVolumes({ master: s.volume.master, music: s.volume.music, sfx: s.volume.sfx });
    audio.useRecorded = s.recordedSfx;
    if (this.engine.setting !== s.quality) this.engine.setQualitySetting(s.quality);
  }

  async init(onProgress: (p: number, label: string) => void): Promise<void> {
    onProgress(0.05, 'Inicializando o motor gráfico');
    await new Promise((r) => setTimeout(r, 30));
    onProgress(0.1, 'Sintetizando efeitos sonoros');
    await audio.prerender((p) => onProgress(0.1 + p * 0.45, 'Sintetizando efeitos sonoros'));
    // sons gravados chegam em segundo plano, sem atrasar o carregamento
    void audio.loadSamples();
    // modelos GLB opcionais do elenco (sem arquivo ou com falha, fica o modelo procedural)
    const glbs = ROSTER.filter((r) => r.modelUrl);
    for (const [i, r] of glbs.entries()) {
      onProgress(0.55, `Carregando modelo 3D (${i + 1}/${glbs.length})`);
      await preloadModel(r.modelUrl!);
    }
    onProgress(0.55, 'Modelando lutadores');
    let i = 0;
    for (const r of ROSTER) {
      this.portraits[r.id] = this.makePortrait(r.appearance, r.classId);
      onProgress(0.55 + (++i / ROSTER.length) * 0.3, `Modelando ${r.name}`);
      await new Promise((res) => setTimeout(res, 0));
    }
    onProgress(0.9, 'Preparando o palco');
    this.showShowcase([], 'menu');
    onProgress(1, 'Pronto');
  }

  /** Renderiza um retrato (busto) do personagem para a interface. */
  makePortrait(app: AppearanceConfig, classId: ClassId, skin = 0, size = 192): string {
    const r = this.engine.renderer;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#14121c');
    scene.add(new THREE.HemisphereLight('#ffffff', '#3a3040', 1.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(1.5, 2.5, 3);
    const rim = new THREE.DirectionalLight(app.auraColor, 3);
    rim.position.set(-2, 1.5, -2);
    scene.add(key, rim);
    const model = new CharacterModel(applySkin(app, skin), classId, { outlines: true, fabric: null, shadows: false });
    model.applyPose(compile(STANCES[classId]));
    model.setFacing(1, 1.15);
    scene.add(model.group);
    model.group.updateMatrixWorld(true);
    const head = model.boneWorld('head');
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
    cam.position.set(head.x + 0.15, head.y + 0.08, head.z + 0.95);
    cam.lookAt(head.x, head.y + 0.03, head.z);
    const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace });
    const prevTone = r.toneMapping;
    const prevShadow = r.shadowMap.enabled;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.setRenderTarget(rt);
    r.render(scene, cam);
    const px = new Uint8Array(size * size * 4);
    r.readRenderTargetPixels(rt, 0, 0, size, size, px);
    r.setRenderTarget(null);
    r.toneMapping = prevTone;
    r.shadowMap.enabled = prevShadow;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    g.putImageData(img, 0, 0);
    model.dispose();
    rt.dispose();
    return c.toDataURL('image/jpeg', 0.86);
  }

  showShowcase(entries: ShowcaseEntry[], layout: ShowcaseScene['layout'], accent?: string): ShowcaseScene {
    this.stopFight();
    if (!this.showcase) {
      this.showcase = new ShowcaseScene(this.engine, accent);
      this.engine.setScene(this.showcase);
    }
    this.showcase.setLayout(layout);
    this.showcase.autoRotate = layout !== 'versus';
    if (accent) this.showcase.setAccent(accent);
    this.showcase.setEntries(entries);
    return this.showcase;
  }

  startFight(match: MatchController, cb: FightCallbacks): FightScene {
    this.showcase = null;
    this.fight = new FightScene(this.engine, match, this.hud, this.settings, this.input, cb);
    this.engine.setScene(this.fight);
    return this.fight;
  }

  get currentFight(): FightScene | null { return this.fight; }

  stopFight(): void {
    if (this.fight) {
      this.fight = null;
      this.showcase = null;
      this.engine.setScene(null);
    }
  }
}
