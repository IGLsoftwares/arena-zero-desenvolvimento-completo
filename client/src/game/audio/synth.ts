/**
 * Síntese procedural de efeitos sonoros (todos originais). Cada receita monta um pequeno grafo
 * WebAudio em camadas — transiente, corpo, textura e cauda — e é pré-renderizada em
 * OfflineAudioContext com variações aleatórias (pitch, filtros) para evitar repetição.
 */
type Ctx = BaseAudioContext;
export type Recipe = (ctx: Ctx, out: AudioNode, r: () => number) => void;

const noiseCache = new WeakMap<Ctx, Record<string, AudioBuffer>>();

export function noise(ctx: Ctx, kind: 'white' | 'pink' | 'brown' = 'white', seconds = 2): AudioBuffer {
  let cache = noiseCache.get(ctx);
  if (!cache) { cache = {}; noiseCache.set(ctx, cache); }
  const key = `${kind}${seconds}`;
  if (cache[key]) return cache[key];
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w;
    else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
    } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
  }
  cache[key] = buf;
  return buf;
}

export function src(ctx: Ctx, kind: 'white' | 'pink' | 'brown' = 'white', t = 0, dur = 1): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx, kind, 2);
  s.loop = true;
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
  return s;
}

export function gain(ctx: Ctx, v = 1): GainNode { const g = ctx.createGain(); g.gain.value = v; return g; }

export function filt(ctx: Ctx, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f;
}

/** envelope percussivo (ataque linear, decaimento exponencial) */
export function env(p: AudioParam, t: number, a: number, d: number, peak = 1, floor = 0.0001): void {
  p.setValueAtTime(floor, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.exponentialRampToValueAtTime(floor, t + a + d);
}

export function osc(ctx: Ctx, type: OscillatorType, f0: number, t: number, dur: number, f1?: number, glide = dur): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + glide);
  o.start(t);
  o.stop(t + dur + 0.05);
  return o;
}

function shaper(ctx: Ctx, amount = 2): WaveShaperNode {
  const w = ctx.createWaveShaper();
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / n) * 2 - 1; c[i] = Math.tanh(x * amount) / Math.tanh(amount); }
  w.curve = c;
  return w;
}

/** camada: fonte -> filtros -> ganho com envelope -> destino */
function chain(nodes: AudioNode[]): AudioNode { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }

function thump(ctx: Ctx, out: AudioNode, f0: number, f1: number, dur: number, vol: number, drive = 2.2) {
  const o = osc(ctx, 'sine', f0, 0, dur, f1, dur * 0.7);
  const g = gain(ctx, 0); env(g.gain, 0, 0.002, dur, vol);
  chain([o, shaper(ctx, drive), g, out]);
}
function noiseHit(ctx: Ctx, out: AudioNode, type: BiquadFilterType, freq: number, q: number, dur: number, vol: number, kind: 'white' | 'pink' | 'brown' = 'white', t = 0) {
  const n = src(ctx, kind, t, dur + 0.02);
  const g = gain(ctx, 0); env(g.gain, t, 0.001, dur, vol);
  chain([n, filt(ctx, type, freq, q), g, out]);
}
function bell(ctx: Ctx, out: AudioNode, freqs: number[], dur: number, vol: number, t = 0, type: OscillatorType = 'sine') {
  freqs.forEach((f, i) => {
    const o = osc(ctx, type, f, t, dur);
    const g = gain(ctx, 0); env(g.gain, t, 0.001, dur * (1 - i * 0.12), vol / (1 + i * 0.6));
    chain([o, g, out]);
  });
}
function sweep(ctx: Ctx, out: AudioNode, f0: number, f1: number, dur: number, vol: number, q = 1.2, kind: 'white' | 'pink' = 'pink', t = 0, attack = 0.35) {
  const n = src(ctx, kind, t, dur);
  const f = filt(ctx, 'bandpass', f0, q);
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = gain(ctx, 0); env(g.gain, t, dur * attack, dur * (1 - attack), vol);
  chain([n, f, g, out]);
}
function crackle(ctx: Ctx, out: AudioNode, dur: number, density: number, freq: number, vol: number, r: () => number, t0 = 0) {
  const n = Math.floor(dur * density);
  for (let i = 0; i < n; i++) {
    const t = t0 + r() * dur;
    noiseHit(ctx, out, 'bandpass', freq * (0.6 + r() * 0.9), 2, 0.004 + r() * 0.012, vol * (0.3 + r() * 0.7), 'white', t);
  }
}

export const RECIPES: Record<string, { dur: number; variants: number; recipe: Recipe }> = {
  hitLight: { dur: 0.35, variants: 4, recipe: (c, o, r) => {
    const k = 0.9 + r() * 0.25;
    noiseHit(c, o, 'highpass', 3200, 0.7, 0.006, 0.7);
    thump(c, o, 150 * k, 55 * k, 0.12, 0.95);
    noiseHit(c, o, 'bandpass', 1300 * k, 1.1, 0.06, 0.55, 'pink');
    noiseHit(c, o, 'lowpass', 500, 0.7, 0.09, 0.3, 'brown');
  } },
  hitHeavy: { dur: 0.7, variants: 4, recipe: (c, o, r) => {
    const k = 0.9 + r() * 0.2;
    noiseHit(c, o, 'highpass', 2200, 0.7, 0.016, 0.9);
    thump(c, o, 180 * k, 38 * k, 0.26, 1.0, 3);
    thump(c, o, 62 * k, 30, 0.4, 0.7, 1.4);
    noiseHit(c, o, 'bandpass', 800 * k, 0.9, 0.12, 0.6, 'pink');
    noiseHit(c, o, 'lowpass', 300, 0.7, 0.25, 0.45, 'brown');
  } },
  hitSlash: { dur: 0.6, variants: 4, recipe: (c, o, r) => {
    const k = 0.92 + r() * 0.18;
    noiseHit(c, o, 'highpass', 4200, 0.8, 0.035, 0.6);
    bell(c, o, [1240 * k, 2210 * k, 3170 * k, 4520 * k, 5890 * k], 0.35, 0.22);
    thump(c, o, 120, 50, 0.1, 0.5);
    sweep(c, o, 6000, 2000, 0.08, 0.4, 1, 'white', 0, 0.2);
  } },
  block: { dur: 0.35, variants: 3, recipe: (c, o, r) => {
    const k = 0.9 + r() * 0.2;
    thump(c, o, 210 * k, 90, 0.08, 0.8, 1.6);
    noiseHit(c, o, 'lowpass', 900, 0.8, 0.06, 0.55, 'pink');
    bell(c, o, [880 * k, 1460 * k], 0.12, 0.08);
  } },
  parry: { dur: 1.1, variants: 2, recipe: (c, o, r) => {
    const k = 0.95 + r() * 0.1;
    noiseHit(c, o, 'highpass', 5000, 0.7, 0.02, 0.7);
    bell(c, o, [2000 * k, 3010 * k, 4520 * k, 6230 * k], 0.9, 0.25, 0, 'sine');
    bell(c, o, [1000 * k], 0.6, 0.18, 0, 'triangle');
  } },
  whooshLight: { dur: 0.25, variants: 4, recipe: (c, o, r) => { sweep(c, o, 500 + r() * 300, 2600 + r() * 800, 0.16, 0.55, 1.6); } },
  whooshHeavy: { dur: 0.45, variants: 3, recipe: (c, o, r) => {
    sweep(c, o, 260 + r() * 120, 1300, 0.3, 0.7, 1.1);
    sweep(c, o, 120, 400, 0.3, 0.35, 0.8, 'pink');
  } },
  step: { dur: 0.12, variants: 4, recipe: (c, o, r) => { noiseHit(c, o, 'lowpass', 1200 + r() * 600, 0.7, 0.04, 0.4, 'pink'); thump(c, o, 95, 60, 0.05, 0.3, 1.2); } },
  land: { dur: 0.4, variants: 2, recipe: (c, o) => { thump(c, o, 110, 45, 0.16, 0.9); noiseHit(c, o, 'lowpass', 600, 0.7, 0.14, 0.5, 'brown'); } },
  jump: { dur: 0.25, variants: 2, recipe: (c, o) => { sweep(c, o, 400, 1800, 0.15, 0.35, 1.4); noiseHit(c, o, 'bandpass', 2200, 1.5, 0.05, 0.25); } },
  dodge: { dur: 0.3, variants: 2, recipe: (c, o) => { sweep(c, o, 900, 3000, 0.18, 0.5, 2); noiseHit(c, o, 'bandpass', 1500, 1, 0.12, 0.25, 'pink'); } },
  fireCast: { dur: 0.9, variants: 2, recipe: (c, o, r) => {
    sweep(c, o, 200, 1800, 0.45, 0.6, 0.9);
    noiseHit(c, o, 'lowpass', 220, 0.7, 0.6, 0.6, 'brown');
    crackle(c, o, 0.7, 70, 3000, 0.35, r);
    const t = osc(c, 'sawtooth', 110, 0, 0.5, 330, 0.4); const g = gain(c, 0); env(g.gain, 0, 0.05, 0.45, 0.12); chain([t, filt(c, 'lowpass', 1200), g, o]);
  } },
  explosion: { dur: 1.4, variants: 3, recipe: (c, o, r) => {
    const n = src(c, 'pink', 0, 1.3); const f = filt(c, 'lowpass', 5000, 0.6); f.frequency.setValueAtTime(5000, 0); f.frequency.exponentialRampToValueAtTime(180, 1.0);
    const g = gain(c, 0); env(g.gain, 0, 0.004, 1.1, 1.0); chain([n, f, shaper(c, 2), g, o]);
    thump(c, o, 70, 28, 0.7, 1.0, 1.5);
    crackle(c, o, 0.9, 60, 2200, 0.3, r, 0.05);
  } },
  wind: { dur: 0.7, variants: 2, recipe: (c, o, r) => {
    sweep(c, o, 1500, 6500, 0.35, 0.5, 2.4, 'white');
    const w = osc(c, 'sine', 1900 + r() * 300, 0, 0.4, 900); const g = gain(c, 0); env(g.gain, 0, 0.05, 0.35, 0.12); chain([w, g, o]);
    sweep(c, o, 600, 1400, 0.5, 0.3, 0.8, 'pink', 0.05);
  } },
  lightning: { dur: 0.9, variants: 3, recipe: (c, o, r) => {
    noiseHit(c, o, 'highpass', 1800, 0.7, 0.03, 1.0);
    const s = osc(c, 'sawtooth', 70 + r() * 30, 0, 0.6); const fm = osc(c, 'square', 31 + r() * 20, 0, 0.6); const fg = gain(c, 60); fm.connect(fg); fg.connect(s.frequency);
    const g = gain(c, 0); env(g.gain, 0, 0.005, 0.55, 0.4); chain([s, filt(c, 'lowpass', 2500), g, o]);
    crackle(c, o, 0.8, 140, 2600, 0.45, r);
  } },
  arcane: { dur: 1.2, variants: 2, recipe: (c, o, r) => {
    const k = 0.95 + r() * 0.1;
    [880, 1320, 1760, 2640].forEach((f, i) => { const os = osc(c, 'sine', f * k, i * 0.05, 0.9); const m = osc(c, 'sine', f * k * 1.5, i * 0.05, 0.9); const mg = gain(c, f * 0.6); m.connect(mg); mg.connect(os.frequency); const g = gain(c, 0); env(g.gain, i * 0.05, 0.01, 0.8, 0.14); chain([os, g, o]); });
    sweep(c, o, 2000, 8000, 0.6, 0.18, 3, 'white');
  } },
  shadow: { dur: 0.9, variants: 2, recipe: (c, o) => {
    const g = gain(c, 0); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(0.5, 0.35); g.gain.exponentialRampToValueAtTime(0.0001, 0.8);
    const f = filt(c, 'lowpass', 900, 1.5);
    [55, 58.3, 82].forEach((fr) => osc(c, 'sawtooth', fr, 0, 0.8).connect(f));
    chain([f, g, o]);
    sweep(c, o, 300, 1200, 0.5, 0.4, 1, 'pink', 0.1, 0.7);
  } },
  earth: { dur: 1.1, variants: 2, recipe: (c, o, r) => {
    noiseHit(c, o, 'lowpass', 160, 0.7, 0.9, 1.0, 'brown');
    thump(c, o, 80, 32, 0.5, 0.8, 2);
    crackle(c, o, 0.6, 50, 450, 0.6, r);
  } },
  spirit: { dur: 1.2, variants: 2, recipe: (c, o, r) => {
    const k = 0.97 + r() * 0.06;
    bell(c, o, [1046 * k, 1568 * k, 2093 * k, 3136 * k], 1.0, 0.18, 0, 'sine');
    sweep(c, o, 3000, 900, 0.8, 0.15, 1.5, 'white', 0, 0.2);
  } },
  void: { dur: 1.3, variants: 2, recipe: (c, o) => {
    const d = osc(c, 'sine', 40, 0, 1.2, 130, 1.0); const g = gain(c, 0); env(g.gain, 0, 0.4, 0.8, 0.7); chain([d, shaper(c, 3), g, o]);
    sweep(c, o, 8000, 400, 1.0, 0.25, 4, 'white', 0, 0.8);
  } },
  beam: { dur: 1.6, variants: 1, recipe: (c, o) => {
    const f = filt(c, 'lowpass', 1400, 2);
    const lfo = osc(c, 'sine', 9, 0, 1.6); const lg = gain(c, 500); lfo.connect(lg); lg.connect(f.frequency);
    [110, 220.5, 331].forEach((fr) => osc(c, 'sawtooth', fr, 0, 1.6).connect(f));
    const g = gain(c, 0); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(0.35, 0.1); g.gain.setValueAtTime(0.35, 1.3); g.gain.exponentialRampToValueAtTime(0.0001, 1.6);
    chain([f, g, o]);
    sweep(c, o, 3000, 3000, 1.5, 0.2, 0.5, 'white', 0, 0.1);
  } },
  ultimate: { dur: 1.6, variants: 1, recipe: (c, o) => {
    sweep(c, o, 200, 6000, 0.8, 0.7, 1.4, 'pink', 0, 0.95);
    const s = osc(c, 'sawtooth', 80, 0, 0.85, 640, 0.8); const g = gain(c, 0); env(g.gain, 0, 0.75, 0.1, 0.2); chain([s, filt(c, 'lowpass', 3000), g, o]);
    const boomT = 0.82;
    const b = osc(c, 'sine', 90, boomT, 0.7, 30, 0.6); const bg = gain(c, 0); env(bg.gain, boomT, 0.005, 0.7, 1.0); chain([b, shaper(c, 2.5), bg, o]);
    noiseHit(c, o, 'lowpass', 2500, 0.7, 0.5, 0.7, 'pink', boomT);
  } },
  ko: { dur: 2.4, variants: 1, recipe: (c, o, r) => {
    thump(c, o, 120, 25, 1.2, 1.0, 3);
    const n = src(c, 'pink', 0, 2); const f = filt(c, 'lowpass', 6000); f.frequency.exponentialRampToValueAtTime(120, 1.6); const g = gain(c, 0); env(g.gain, 0, 0.005, 1.8, 0.9); chain([n, f, g, o]);
    bell(c, o, [311, 497, 744, 1033], 2.0, 0.12);
    crackle(c, o, 1.2, 40, 1800, 0.25, r);
  } },
  grab: { dur: 0.3, variants: 2, recipe: (c, o) => { noiseHit(c, o, 'bandpass', 2000, 1.4, 0.08, 0.5); thump(c, o, 160, 80, 0.08, 0.5); } },
  tech: { dur: 0.5, variants: 1, recipe: (c, o) => { bell(c, o, [1500, 2380, 3550], 0.35, 0.25); noiseHit(c, o, 'highpass', 3000, 0.8, 0.02, 0.6); } },
  guardBreak: { dur: 1.0, variants: 1, recipe: (c, o, r) => {
    noiseHit(c, o, 'highpass', 2500, 0.8, 0.12, 0.8);
    for (let i = 0; i < 14; i++) bell(c, o, [2000 + r() * 6000], 0.2 + r() * 0.5, 0.08, r() * 0.25);
    thump(c, o, 140, 50, 0.2, 0.7);
  } },
  buff: { dur: 1.0, variants: 1, recipe: (c, o) => { [523, 659, 784, 1046].forEach((f, i) => bell(c, o, [f], 0.6, 0.12, i * 0.06, 'triangle')); sweep(c, o, 800, 5000, 0.6, 0.2, 2); } },
  counter: { dur: 0.6, variants: 1, recipe: (c, o) => { noiseHit(c, o, 'highpass', 4000, 0.8, 0.02, 0.8); bell(c, o, [2600, 3900], 0.4, 0.2); sweep(c, o, 6000, 1500, 0.15, 0.5, 1, 'white', 0, 0.1); } },
  uiHover: { dur: 0.08, variants: 2, recipe: (c, o, r) => { bell(c, o, [1800 + r() * 200], 0.04, 0.18); noiseHit(c, o, 'highpass', 6000, 0.7, 0.008, 0.15); } },
  uiClick: { dur: 0.25, variants: 1, recipe: (c, o) => { bell(c, o, [660], 0.08, 0.25, 0, 'triangle'); bell(c, o, [990], 0.12, 0.25, 0.06, 'triangle'); } },
  uiBack: { dur: 0.25, variants: 1, recipe: (c, o) => { bell(c, o, [880], 0.08, 0.22, 0, 'triangle'); bell(c, o, [587], 0.12, 0.22, 0.06, 'triangle'); } },
  uiConfirm: { dur: 0.8, variants: 1, recipe: (c, o) => { sweep(c, o, 300, 3000, 0.25, 0.4, 1.2); [440, 554, 659, 880].forEach((f) => bell(c, o, [f], 0.5, 0.1, 0.12, 'sawtooth')); } },
  gong: { dur: 3.0, variants: 1, recipe: (c, o) => {
    [110, 172.5, 236, 311, 398].forEach((f, i) => { const os = osc(c, 'sine', f, 0, 2.8, f * 0.985, 2.8); const g = gain(c, 0); env(g.gain, 0, 0.01, 2.7 - i * 0.3, 0.3 / (1 + i * 0.5)); chain([os, g, o]); });
    noiseHit(c, o, 'lowpass', 1200, 0.7, 0.3, 0.4, 'pink');
  } },
  fight: { dur: 1.2, variants: 1, recipe: (c, o) => {
    thump(c, o, 140, 35, 0.5, 1.0, 3);
    noiseHit(c, o, 'lowpass', 3000, 0.7, 0.4, 0.6, 'pink');
    const f = filt(c, 'lowpass', 2200, 1);
    [146.8, 220, 293.7, 349.2].forEach((fr) => osc(c, 'sawtooth', fr, 0.02, 0.9).connect(f));
    const g = gain(c, 0); env(g.gain, 0.02, 0.01, 0.9, 0.22); chain([f, g, o]);
  } },
  victory: { dur: 2.2, variants: 1, recipe: (c, o) => { [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => bell(c, o, [f, f * 2], 1.2, 0.16, i * 0.12, 'triangle')); } },
  defeat: { dur: 2.2, variants: 1, recipe: (c, o) => { [440, 392, 349.2, 293.7].forEach((f, i) => bell(c, o, [f], 1.0, 0.16, i * 0.25, 'triangle')); } },
  crowd: { dur: 2.0, variants: 2, recipe: (c, o, r) => {
    for (let i = 0; i < 10; i++) { const t = r() * 0.4; sweep(c, o, 500 + r() * 900, 700 + r() * 1200, 1.4, 0.12, 2.5, 'pink', t, 0.3); }
  } },
};

/** Ambiências em loop (renderizadas uma vez). */
export const AMBIENCES: Record<string, { dur: number; recipe: Recipe }> = {
  rain: { dur: 6, recipe: (c, o, r) => {
    const n = src(c, 'pink', 0, 6); const g = gain(c, 0.55); chain([n, filt(c, 'highpass', 500), filt(c, 'lowpass', 7000), g, o]);
    for (let i = 0; i < 260; i++) noiseHit(c, o, 'bandpass', 2500 + r() * 4000, 3, 0.006, 0.08 + r() * 0.12, 'white', r() * 5.9);
    const rumble = src(c, 'brown', 0, 6); chain([rumble, filt(c, 'lowpass', 120), gain(c, 0.25), o]);
  } },
  wind: { dur: 8, recipe: (c, o) => {
    const n = src(c, 'brown', 0, 8); const f = filt(c, 'bandpass', 400, 0.6);
    const l = osc(c, 'sine', 0.15, 0, 8); const lg = gain(c, 250); l.connect(lg); lg.connect(f.frequency);
    chain([n, f, gain(c, 0.9), o]);
  } },
  forest: { dur: 8, recipe: (c, o, r) => {
    const n = src(c, 'pink', 0, 8); chain([n, filt(c, 'bandpass', 600, 0.4), gain(c, 0.15), o]);
    for (let i = 0; i < 40; i++) { const t = r() * 7.8; const os = osc(c, 'sine', 4300 + r() * 400, t, 0.15); const g = gain(c, 0); env(g.gain, t, 0.01, 0.12, 0.03); const am = osc(c, 'square', 32, t, 0.15); const ag = gain(c, 0.5); am.connect(ag); ag.connect(g.gain); chain([os, g, o]); }
    for (let i = 0; i < 6; i++) { const t = r() * 7.5; const f0 = 2000 + r() * 1500; for (let k = 0; k < 3; k++) { const os = osc(c, 'sine', f0, t + k * 0.11, 0.08, f0 * 1.4); const g = gain(c, 0); env(g.gain, t + k * 0.11, 0.005, 0.07, 0.05); chain([os, g, o]); } }
  } },
  sand: { dur: 8, recipe: (c, o) => {
    const n = src(c, 'brown', 0, 8); const f = filt(c, 'bandpass', 500, 0.5); const l = osc(c, 'sine', 0.12, 0, 8); const lg = gain(c, 300); l.connect(lg); lg.connect(f.frequency); chain([n, f, gain(c, 0.7), o]);
    const h = src(c, 'white', 0, 8); chain([h, filt(c, 'highpass', 5000), gain(c, 0.05), o]);
  } },
  hum: { dur: 6, recipe: (c, o) => {
    [60, 120, 180].forEach((f, i) => { const os = osc(c, 'sine', f, 0, 6); chain([os, gain(c, 0.05 / (i + 1)), o]); });
    const n = src(c, 'pink', 0, 6); const f = filt(c, 'bandpass', 500, 0.8); const l = osc(c, 'sine', 0.3, 0, 6); const lg = gain(c, 0.08); const g = gain(c, 0.12); l.connect(lg); lg.connect(g.gain); chain([n, f, g, o]);
  } },
  void: { dur: 8, recipe: (c, o, r) => {
    [41, 55, 55.6].forEach((f) => { const os = osc(c, 'sine', f, 0, 8); chain([os, gain(c, 0.12), o]); });
    for (let i = 0; i < 18; i++) { const t = r() * 7.5; bell(c, o, [1800 + r() * 2500], 1.2, 0.02, t); }
    const n = src(c, 'pink', 0, 8); chain([n, filt(c, 'lowpass', 300), gain(c, 0.1), o]);
  } },
};

/** Impulso de reverberação sintético (ruído estéreo com decaimento exponencial). */
export function impulse(ctx: BaseAudioContext, seconds = 1.8, decay = 3): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < 400 ? i / 400 : 1);
  }
  return buf;
}
