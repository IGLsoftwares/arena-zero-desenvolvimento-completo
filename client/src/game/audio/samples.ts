/**
 * Amostras gravadas (licenças livres, ver ASSETS.md) que reforçam os efeitos sintetizados.
 *
 * Cada entrada associa um nome de efeito usado em `audio.play()` a variações gravadas.
 * `layer` é o volume do efeito sintetizado tocado junto (0 = só a gravação): o sintetizado
 * dá o "estalo" estilizado de anime e a gravação dá o corpo realista do impacto.
 * Se um arquivo não carregar, o efeito sintetizado continua funcionando sozinho.
 */
export interface SampleSet { files: string[]; gain?: number; layer?: number }

const sfx = (base: string, n: number): string[] => Array.from({ length: n }, (_, i) => `/audio/sfx/${base}_${i + 1}.wav`);

export const SAMPLE_MANIFEST: Record<string, SampleSet> = {
  hitLight: { files: sfx('hit_light', 8), gain: 0.8, layer: 0.45 },
  hitHeavy: { files: sfx('hit_heavy', 8), gain: 0.95, layer: 0.55 },
  hitSlash: { files: sfx('slash', 8), gain: 0.7, layer: 0.5 },
  parry: { files: sfx('clash', 4), gain: 0.75, layer: 0.55 },
  block: { files: sfx('block', 7), gain: 0.8, layer: 0.35 },
  whooshLight: { files: sfx('swish_light', 4), gain: 0.7, layer: 0.3 },
  whooshHeavy: { files: sfx('swish_heavy', 5), gain: 0.8, layer: 0.35 },
  land: { files: sfx('thud', 3), gain: 0.9, layer: 0.5 },
  guardBreak: { files: sfx('shatter', 3), gain: 0.75, layer: 0.6 },
  earth: { files: sfx('rock', 3), gain: 0.7, layer: 0.6 },
  explosion: { files: sfx('rock', 3), gain: 0.5, layer: 0.9 },
  fireCast: { files: sfx('fire', 4), gain: 0.7, layer: 0.6 },
  arcane: { files: sfx('spell', 2), gain: 0.6, layer: 0.7 },
  coins: { files: sfx('coins', 2), gain: 0.7, layer: 0 },
};

/** Falas da locutora (gravadas, em inglês, como é tradição nos jogos de luta). */
export const VOICE_LINES = [
  'round_1', 'round_2', 'round_3', 'final_round', 'fight', 'ko', 'perfect', 'game_set',
  'ready', 'select_your_character', 'continue', 'game_over', 'new_record',
] as const;
export type VoiceLine = (typeof VOICE_LINES)[number];
