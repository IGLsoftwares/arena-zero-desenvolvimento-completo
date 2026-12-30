import { AMBIENCES, RECIPES, impulse, noise } from './synth';
import { MusicPlayer } from './music';
import { SAMPLE_MANIFEST, VOICE_LINES, type VoiceLine } from './samples';

/**
 * Motor de áudio: barramentos (geral, música, efeitos, interface, ambiência), compressor,
 * reverb por convolução, espacialização estéreo, cache de efeitos pré-renderizados,
 * ambiência em loop e música procedural.
 *
 * Amostras gravadas (samples.ts) são carregadas em segundo plano e tocadas junto com o efeito
 * sintetizado de mesmo nome (camadas). Sem elas, tudo continua funcionando só com síntese.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private uiBus!: GainNode;
  private ambBus!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private buffers = new Map<string, AudioBuffer[]>();
  private ambience: { src: AudioBufferSourceNode; gain: GainNode; id: string } | null = null;
  private ambienceBuffers = new Map<string, AudioBuffer>();
  music: MusicPlayer | null = null;
  private volumes = { master: 0.8, music: 0.6, sfx: 0.85 };
  private pendingMusic: string | null = null;
  private pendingAmbience: string | null = null;
  private renderPromise: Promise<void> | null = null;
  ready = false;
  private lastPlay = new Map<string, number>();
  private recorded = new Map<string, { bufs: AudioBuffer[]; gain: number; layer: number }>();
  private voices = new Map<string, AudioBuffer>();
  private voiceSrc: AudioBufferSourceNode | null = null;
  private samplesPromise: Promise<void> | null = null;
  /** Usa as amostras gravadas quando carregadas (configurável). */
  useRecorded = true;
  /** Fallback quando um efeito não tem síntese própria. */
  private fallbacks: Record<string, string> = { coins: 'uiConfirm' };

  /** Pré-renderiza todos os efeitos (pode rodar antes do primeiro gesto do usuário). */
  prerender(onProgress?: (p: number) => void): Promise<void> {
    if (this.renderPromise) return this.renderPromise;
    const entries = Object.entries(RECIPES);
    const total = entries.reduce((s, [, r]) => s + r.variants, 0) + Object.keys(AMBIENCES).length;
    let done = 0;
    const sr = 44100;
    const renderOne = async (dur: number, recipe: (ctx: BaseAudioContext, out: AudioNode, r: () => number) => void, seed: number) => {
      const oc = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
      let s = seed * 9301 + 49297;
      const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      const out = oc.createGain();
      out.connect(oc.destination);
      recipe(oc, out, r);
      return oc.startRendering();
    };
    this.renderPromise = (async () => {
      for (const [name, def] of entries) {
        const list: AudioBuffer[] = [];
        for (let v = 0; v < def.variants; v++) {
          list.push(await renderOne(def.dur, def.recipe, v + name.length * 7));
          done++;
          onProgress?.(done / total);
        }
        this.buffers.set(name, list);
      }
      for (const [name, def] of Object.entries(AMBIENCES)) {
        this.ambienceBuffers.set(name, await renderOne(def.dur, def.recipe, name.length));
        done++;
        onProgress?.(done / total);
      }
    })();
    return this.renderPromise;
  }

  /** Cria o AudioContext no primeiro gesto (política de autoplay dos navegadores). */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.master);
    this.uiBus = ctx.createGain(); this.uiBus.connect(this.master);
    this.ambBus = ctx.createGain(); this.ambBus.connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse(ctx, 1.9, 3.2);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.22;
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.master);
    this.music = new MusicPlayer(ctx, this.musicBus, noise(ctx, 'white', 2));
    this.applyVolumes();
    this.ready = true;
    if (this.pendingMusic) { this.music.play(this.pendingMusic); this.pendingMusic = null; }
    if (this.pendingAmbience) { const a = this.pendingAmbience; this.pendingAmbience = null; this.playAmbience(a); }
  }

  setVolumes(v: Partial<{ master: number; music: number; sfx: number }>): void {
    Object.assign(this.volumes, v);
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.master, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.volumes.music * 0.55, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx, t, 0.03);
    this.uiBus.gain.setTargetAtTime(this.volumes.sfx * 0.7, t, 0.03);
    this.ambBus.gain.setTargetAtTime(this.volumes.sfx * 0.35, t, 0.03);
  }

  private async decode(url: string): Promise<AudioBuffer> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const data = await res.arrayBuffer();
    const ctx = this.ctx ?? new OfflineAudioContext(1, 1, 44100);
    return ctx.decodeAudioData(data);
  }

  /** Registra (ou acrescenta) uma variação gravada para um efeito. */
  async registerSample(name: string, url: string, opts: { gain?: number; layer?: number } = {}): Promise<void> {
    const buf = await this.decode(url);
    const cur = this.recorded.get(name);
    if (cur) cur.bufs.push(buf);
    else this.recorded.set(name, { bufs: [buf], gain: opts.gain ?? 1, layer: opts.layer ?? 0 });
  }

  /**
   * Carrega todas as amostras gravadas e falas da locutora em segundo plano.
   * Falhas individuais são registradas no console e o efeito sintetizado é mantido.
   */
  loadSamples(): Promise<void> {
    if (this.samplesPromise) return this.samplesPromise;
    const jobs: (() => Promise<void>)[] = [];
    for (const [name, set] of Object.entries(SAMPLE_MANIFEST)) {
      for (const url of set.files) jobs.push(() => this.registerSample(name, url, set));
    }
    for (const v of VOICE_LINES) jobs.push(async () => { this.voices.set(v, await this.decode(`/audio/voice/${v}.wav`)); });
    let failed = 0;
    const worker = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) await job().catch(() => { failed++; });
    };
    this.samplesPromise = Promise.all([worker(), worker(), worker(), worker()]).then(() => {
      if (failed) console.warn(`[áudio] ${failed} amostra(s) gravada(s) não carregaram; usando síntese.`);
    });
    return this.samplesPromise;
  }

  get recordedCount(): number { let n = 0; this.recorded.forEach((r) => { n += r.bufs.length; }); return n + this.voices.size; }

  /** Toca um efeito. pan: -1..1, rate: multiplicador de pitch. */
  play(name: string, opts: { volume?: number; pan?: number; rate?: number; ui?: boolean; reverb?: number } = {}): void {
    if (!this.ctx || !this.ready) return;
    // evita empilhar o mesmo som no mesmo instante
    const now = this.ctx.currentTime;
    if ((this.lastPlay.get(name) ?? -1) > now - 0.025) return;
    this.lastPlay.set(name, now);
    const rec = this.useRecorded ? this.recorded.get(name) : undefined;
    const synth = this.buffers.get(name);
    const vol = opts.volume ?? 1;
    if (rec?.bufs.length) {
      this.voice1(rec.bufs[Math.floor(Math.random() * rec.bufs.length)], vol * rec.gain, opts);
      if (rec.layer > 0 && synth?.length) this.voice1(synth[Math.floor(Math.random() * synth.length)], vol * rec.layer, opts);
      return;
    }
    if (synth?.length) { this.voice1(synth[Math.floor(Math.random() * synth.length)], vol, opts); return; }
    const fb = this.fallbacks[name];
    if (fb) { this.lastPlay.delete(fb); this.play(fb, opts); }
  }

  private voice1(buf: AudioBuffer, volume: number, opts: { pan?: number; rate?: number; ui?: boolean; reverb?: number }): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = (opts.rate ?? 1) * (0.97 + Math.random() * 0.06);
    const g = ctx.createGain();
    g.gain.value = volume;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan ?? 0));
    s.connect(g); g.connect(p);
    p.connect(opts.ui ? this.uiBus : this.sfxBus);
    if (!opts.ui) {
      const send = ctx.createGain();
      send.gain.value = opts.reverb ?? 0.5;
      p.connect(send); send.connect(this.reverbSend);
    }
    s.start();
  }

  playMusic(id: string): void {
    if (!this.music) { this.pendingMusic = id; return; }
    this.music.play(id);
  }

  stopMusic(): void { this.music?.stop(); }

  setMusicIntensity(v: number): void { if (this.music) this.music.intensity = v; }

  playAmbience(id: string | null): void {
    if (!this.ctx) { this.pendingAmbience = id; return; }
    const now = this.ctx.currentTime;
    if (this.ambience && this.ambience.id === id) return;
    if (this.ambience) {
      const old = this.ambience;
      old.gain.gain.setTargetAtTime(0, now, 0.4);
      setTimeout(() => { try { old.src.stop(); } catch { /* já parado */ } }, 2000);
      this.ambience = null;
    }
    if (!id) return;
    const buf = this.ambienceBuffers.get(id);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, now, 0.8);
    src.connect(g); g.connect(this.ambBus);
    src.start();
    this.ambience = { src, gain: g, id };
  }

  /**
   * Locutor: toca a fala gravada quando disponível (modo 'gravada'); senão usa a síntese
   * de fala do navegador em português com o texto informado.
   */
  speak(line: VoiceLine | null, text: string, opts: { enabled: boolean; mode: 'gravada' | 'sintetizada' }): void {
    if (!opts.enabled) return;
    const buf = line && opts.mode === 'gravada' && this.useRecorded ? this.voices.get(line) : undefined;
    if (buf && this.ctx && this.ready) {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      try { this.voiceSrc?.stop(); } catch { /* já terminou */ }
      const s = this.ctx.createBufferSource();
      s.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 1.1;
      s.connect(g); g.connect(this.uiBus);
      const send = this.ctx.createGain();
      send.gain.value = 0.35;
      g.connect(send); send.connect(this.reverbSend);
      s.start();
      this.voiceSrc = s;
      return;
    }
    this.announce(text, true);
  }

  /** Voz do locutor usando a síntese de fala do navegador (opcional nas configurações). */
  announce(text: string, enabled: boolean): void {
    if (!enabled || !('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    u.rate = 1.05;
    u.pitch = 0.6;
    u.volume = this.volumes.master * this.volumes.sfx;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
}

export const audio = new AudioEngine();
