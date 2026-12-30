/**
 * Sequenciador de música procedural (composições originais geradas por regras).
 * Cada tema define andamento, escala, progressão de acordes, padrões de bateria e timbres.
 * As notas são agendadas com antecedência (lookahead) no relógio do AudioContext.
 */
interface Theme {
  bpm: number;
  root: number; // MIDI
  scale: number[];
  chords: number[][]; // graus da escala por compasso
  kick: string; snare: string; hat: string; // padrões de 16 passos
  bass: string;
  arp: 'up' | 'updown' | 'random' | 'none';
  arpDiv: 8 | 16;
  lead: boolean;
  pad: 'saw' | 'choir' | 'none';
  perc: 'synth' | 'taiko' | 'hand';
  pluck: 'square' | 'triangle' | 'koto' | 'marimba';
  swing?: number;
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PENTA = [0, 3, 5, 7, 10];
const PHRYG_DOM = [0, 1, 4, 5, 7, 8, 10];

export const THEMES: Record<string, Theme> = {
  menu: { bpm: 92, root: 57, scale: MINOR, chords: [[0, 2, 4], [5, 0, 2], [2, 4, 6], [6, 1, 3]], kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x.....x.x.......', arp: 'updown', arpDiv: 16, lead: false, pad: 'saw', perc: 'synth', pluck: 'triangle' },
  neon: { bpm: 118, root: 54, scale: MINOR, chords: [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xx', bass: 'x.xxx.xxx.xxx.xx', arp: 'up', arpDiv: 16, lead: true, pad: 'saw', perc: 'synth', pluck: 'square' },
  temple: { bpm: 96, root: 50, scale: PENTA, chords: [[0, 2, 4], [3, 0, 2], [1, 3, 0], [4, 1, 3]], kick: 'x.....x...x.....', snare: '........x.......', hat: 'x...x...x...x...', bass: 'x.......x.......', arp: 'random', arpDiv: 8, lead: true, pad: 'choir', perc: 'taiko', pluck: 'koto' },
  forest: { bpm: 84, root: 52, scale: DORIAN, chords: [[0, 2, 4], [3, 5, 0], [4, 6, 1], [1, 3, 5]], kick: 'x.........x.....', snare: '....x.......x...', hat: '.x.x.x.x.x.x.x.x', bass: 'x.......x...x...', arp: 'updown', arpDiv: 8, lead: false, pad: 'choir', perc: 'hand', pluck: 'marimba', swing: 0.12 },
  ruins: { bpm: 104, root: 52, scale: PHRYG_DOM, chords: [[0, 2, 4], [1, 3, 5], [0, 2, 4], [6, 1, 3]], kick: 'x..x..x...x..x..', snare: '....x..x....x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'x..x..x...x..x..', arp: 'random', arpDiv: 16, lead: true, pad: 'saw', perc: 'hand', pluck: 'koto' },
  tech: { bpm: 128, root: 48, scale: MINOR, chords: [[0, 2, 4], [0, 2, 4], [5, 0, 2], [6, 1, 3]], kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx', bass: '.xx.xx.x.xx.xx.x', arp: 'up', arpDiv: 16, lead: true, pad: 'saw', perc: 'synth', pluck: 'square' },
  void: { bpm: 90, root: 47, scale: MINOR, chords: [[0, 2, 4], [5, 0, 2], [6, 1, 3], [4, 6, 1]], kick: 'x.......x..x....', snare: '........x.......', hat: '....x.......x...', bass: 'x...............', arp: 'none', arpDiv: 8, lead: true, pad: 'choir', perc: 'synth', pluck: 'triangle' },
  boss: { bpm: 140, root: 50, scale: PHRYG_DOM, chords: [[0, 2, 4], [1, 3, 5], [6, 1, 3], [0, 2, 4]], kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x.x.', hat: 'xxxxxxxxxxxxxxxx', bass: 'xxxxxxxxxxxxxxxx', arp: 'up', arpDiv: 16, lead: true, pad: 'saw', perc: 'taiko', pluck: 'square' },
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class MusicPlayer {
  private theme: Theme | null = null;
  private themeId = '';
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private bus: GainNode;
  private delay: DelayNode;
  private seed = 1;
  private leadNote = 0;
  intensity = 0.5;

  constructor(private ctx: AudioContext, out: AudioNode, private noiseBuf: AudioBuffer) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(out);
    this.delay = ctx.createDelay(1);
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass'; dl.frequency.value = 2500;
    this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay);
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    dl.connect(wet); wet.connect(this.bus);
  }

  get current(): string { return this.themeId; }

  play(id: string): void {
    if (id === this.themeId) return;
    const t = THEMES[id] ?? THEMES.menu;
    const now = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(this.bus.gain.value, now);
    this.bus.gain.linearRampToValueAtTime(0, now + 0.6);
    window.setTimeout(() => {
      this.theme = t;
      this.themeId = id;
      this.step = 0;
      this.seed = [...id].reduce((a, c) => a + c.charCodeAt(0) * 31, 7);
      this.delay.delayTime.value = (60 / t.bpm) * 0.75;
      this.nextTime = this.ctx.currentTime + 0.1;
      const n = this.ctx.currentTime;
      this.bus.gain.cancelScheduledValues(n);
      this.bus.gain.setValueAtTime(0, n);
      this.bus.gain.linearRampToValueAtTime(0.9, n + 1.2);
      if (this.timer === null) this.timer = window.setInterval(() => this.schedule(), 25);
    }, this.themeId ? 600 : 0);
  }

  stop(): void {
    const now = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(this.bus.gain.value, now);
    this.bus.gain.linearRampToValueAtTime(0, now + 0.8);
    this.themeId = '';
    window.setTimeout(() => { if (!this.themeId && this.timer !== null) { clearInterval(this.timer); this.timer = null; } }, 900);
  }

  private rnd(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  private schedule(): void {
    const t = this.theme;
    if (!t) return;
    const spb = 60 / t.bpm / 4;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16) % t.chords.length;
      const swing = s % 2 === 1 ? (t.swing ?? 0) * spb : 0;
      this.playStep(t, s, bar, this.nextTime + swing, spb);
      this.nextTime += spb;
      this.step++;
    }
  }

  private note(deg: number, oct: number, t: Theme): number {
    const n = t.scale.length;
    const o = Math.floor(deg / n);
    const d = ((deg % n) + n) % n;
    return t.root + t.scale[d] + 12 * (oct + o);
  }

  private playStep(t: Theme, s: number, bar: number, time: number, spb: number): void {
    const chord = t.chords[bar];
    const hi = this.intensity;
    if (t.kick[s] === 'x') this.kick(time, t.perc);
    if (t.snare[s] === 'x') this.snare(time, t.perc);
    if (t.hat[s] === 'x' && (hi > 0.3 || s % 4 === 2)) this.hat(time, s % 4 === 2 ? 0.07 : 0.035);
    if (t.bass[s] === 'x') this.bass(mtof(this.note(chord[0], -1, t)), time, spb * 1.8);
    if (s === 0 && t.pad !== 'none') this.pad(chord.map((d) => mtof(this.note(d, 0, t))), time, spb * 16, t.pad);
    if (t.arp !== 'none' && (t.arpDiv === 16 || s % 2 === 0)) {
      const seq = [...chord, chord[0] + t.scale.length];
      let idx = 0;
      const k = t.arpDiv === 16 ? s : s / 2;
      if (t.arp === 'up') idx = k % seq.length;
      else if (t.arp === 'updown') { const p = k % (seq.length * 2 - 2); idx = p < seq.length ? p : seq.length * 2 - 2 - p; }
      else idx = Math.floor(this.rnd() * seq.length);
      if (t.arp !== 'random' || this.rnd() < 0.7) this.pluck(mtof(this.note(seq[idx], 1, t)), time, spb * 1.5, t.pluck, 0.07);
    }
    if (t.lead && hi > 0.45 && (s === 0 || s === 6 || s === 10 || (s === 14 && this.rnd() < 0.5))) {
      this.leadNote = Math.max(-2, Math.min(9, this.leadNote + Math.floor(this.rnd() * 5) - 2));
      if (s === 0) this.leadNote = chord[0] + (this.rnd() < 0.5 ? 0 : 2);
      this.lead(mtof(this.note(this.leadNote, 1, t)), time, spb * (s === 0 ? 5 : 3), t.pluck);
    }
  }

  private out(time: number, dur: number, peak: number, send = 0): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    g.connect(this.bus);
    if (send > 0) { const sg = this.ctx.createGain(); sg.gain.value = send; g.connect(sg); sg.connect(this.delay); }
    return g;
  }

  private kick(time: number, perc: Theme['perc']): void {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(perc === 'taiko' ? 120 : 150, time);
    o.frequency.exponentialRampToValueAtTime(perc === 'taiko' ? 50 : 42, time + 0.12);
    o.connect(this.out(time, perc === 'taiko' ? 0.5 : 0.32, perc === 'taiko' ? 0.6 : 0.55));
    o.start(time); o.stop(time + 0.6);
    if (perc === 'taiko') this.noiseHit(time, 'lowpass', 400, 0.15, 0.25);
  }

  private snare(time: number, perc: Theme['perc']): void {
    if (perc === 'hand') { this.noiseHit(time, 'bandpass', 2500, 0.08, 0.18); return; }
    this.noiseHit(time, 'bandpass', perc === 'taiko' ? 900 : 1800, perc === 'taiko' ? 0.3 : 0.16, 0.22);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(190, time);
    o.connect(this.out(time, 0.1, 0.12));
    o.start(time); o.stop(time + 0.12);
  }

  private hat(time: number, vol: number): void { this.noiseHit(time, 'highpass', 8000, 0.035, vol); }

  private noiseHit(time: number, type: BiquadFilterType, f: number, dur: number, vol: number): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f;
    s.connect(fl); fl.connect(this.out(time, dur, vol));
    s.start(time, Math.random()); s.stop(time + dur + 0.02);
  }

  private bass(freq: number, time: number, dur: number): void {
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(900, time); f.frequency.exponentialRampToValueAtTime(180, time + dur);
    o.connect(f); f.connect(this.out(time, dur, 0.16));
    o.start(time); o.stop(time + dur + 0.05);
  }

  private pad(freqs: number[], time: number, dur: number, kind: Theme['pad']): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(kind === 'choir' ? 0.05 : 0.045, time + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, time + dur);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'choir' ? 1600 : 1100;
    f.connect(g); g.connect(this.bus);
    for (const fr of freqs) for (const det of [-7, 7]) {
      const o = this.ctx.createOscillator();
      o.type = kind === 'choir' ? 'triangle' : 'sawtooth';
      o.frequency.value = fr; o.detune.value = det;
      if (kind === 'choir') { const v = this.ctx.createOscillator(); v.frequency.value = 5; const vg = this.ctx.createGain(); vg.gain.value = 6; v.connect(vg); vg.connect(o.detune); v.start(time); v.stop(time + dur + 0.1); }
      o.connect(f); o.start(time); o.stop(time + dur + 0.1);
    }
  }

  private pluck(freq: number, time: number, dur: number, kind: Theme['pluck'], vol: number): void {
    const o = this.ctx.createOscillator();
    o.type = kind === 'square' ? 'square' : kind === 'koto' ? 'sawtooth' : 'triangle';
    o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter();
    f.type = kind === 'koto' ? 'bandpass' : 'lowpass';
    f.frequency.setValueAtTime(kind === 'marimba' ? 2000 : 3500, time);
    f.frequency.exponentialRampToValueAtTime(600, time + dur);
    o.connect(f);
    f.connect(this.out(time, kind === 'marimba' ? dur * 0.6 : dur, vol, 0.5));
    if (kind === 'marimba') { const h = this.ctx.createOscillator(); h.frequency.value = freq * 4; h.connect(this.out(time, 0.08, vol * 0.4)); h.start(time); h.stop(time + 0.1); }
    o.start(time); o.stop(time + dur + 0.05);
  }

  private lead(freq: number, time: number, dur: number, kind: Theme['pluck']): void {
    const o = this.ctx.createOscillator();
    o.type = kind === 'koto' ? 'triangle' : 'sawtooth';
    o.frequency.value = freq;
    const v = this.ctx.createOscillator(); v.frequency.value = 5.5; const vg = this.ctx.createGain(); vg.gain.value = 8; v.connect(vg); vg.connect(o.detune);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400;
    o.connect(f);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.06, time + 0.04);
    g.gain.setValueAtTime(0.06, time + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    f.connect(g); g.connect(this.bus);
    const sg = this.ctx.createGain(); sg.gain.value = 0.6; g.connect(sg); sg.connect(this.delay);
    o.start(time); o.stop(time + dur + 0.05); v.start(time); v.stop(time + dur + 0.05);
  }
}
