import type { AppearanceConfig } from './appearance';

/** Cores alternativas (skins) desbloqueáveis por personagem. Puramente cosméticas. */
export const SKINS = [
  { id: 0, name: 'Original', price: 0, how: 'Padrão' },
  { id: 1, name: 'Sombra', price: 300, how: '300 moedas' },
  { id: 2, name: 'Lendária', price: 0, how: 'Vença o Arcade com o personagem' },
  { id: 3, name: 'Neon', price: 600, how: '600 moedas' },
] as const;

function shift(hex: string, h: number, s: number, l: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let hh = 0, ss = 0;
  const ll = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    ss = ll > 0.5 ? d / (2 - max - min) : d / (max + min);
    hh = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh /= 6;
  }
  hh = (hh + h + 1) % 1; ss = Math.min(1, Math.max(0, ss + s)); const L = Math.min(1, Math.max(0, ll + l));
  const q = L < 0.5 ? L * (1 + ss) : L + ss - L * ss, p = 2 * L - q;
  const f = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  r = f(hh + 1 / 3); g = f(hh); b = f(hh - 1 / 3);
  return '#' + [r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

export function applySkin(a: AppearanceConfig, skin = 0): AppearanceConfig {
  switch (skin) {
    case 1: return { ...a, primary: shift(a.primary, 0, -0.2, -0.12), secondary: '#16161c', accent: shift(a.accent, 0.5, 0, 0), auraColor: shift(a.auraColor, 0.5, 0, 0), hairColor: shift(a.hairColor, 0, 0, -0.1), hairTip: shift(a.hairTip, 0.5, 0, 0), eyeColor: shift(a.eyeColor, 0.5, 0, 0) };
    case 2: return { ...a, primary: '#f4efe2', secondary: '#c9a24a', accent: '#ffd36b', auraColor: '#ffd36b', hairTip: '#ffd36b', eyeColor: '#ffd36b', eyeGlow: true };
    case 3: return { ...a, primary: '#0d0d18', secondary: '#1a1a2e', accent: '#ff2bd6', auraColor: '#38e1ff', hairTip: '#38e1ff', eyeColor: '#38e1ff', eyeGlow: true };
    default: return a;
  }
}
