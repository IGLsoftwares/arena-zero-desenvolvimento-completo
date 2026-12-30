import { DEFAULT_KEYS_P1, DEFAULT_KEYS_P2, type InputSettings } from '../game/controls/InputManager';
import type { QualitySetting } from '../game/engine/Quality';

export type Colorblind = 'nenhum' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export interface Settings {
  volume: { master: number; music: number; sfx: number; voice: number };
  /** Usa sons gravados (licença livre) junto com os sintetizados. */
  recordedSfx: boolean;
  quality: QualitySetting;
  showFps: boolean;
  controls: InputSettings & { touchScale: number; touchOpacity: number; vibration: boolean };
  camera: { shake: number; distance: number };
  accessibility: {
    reduceFlashes: boolean;
    highContrast: boolean;
    colorblind: Colorblind;
    uiScale: number;
    subtitles: boolean;
    subtitleSize: number;
    announcer: boolean;
    announcerVoice: 'gravada' | 'sintetizada';
    showInputs: boolean;
  };
  guestName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  volume: { master: 0.8, music: 0.55, sfx: 0.85, voice: 0.8 },
  recordedSfx: true,
  quality: 'auto',
  showFps: false,
  controls: { keysP1: DEFAULT_KEYS_P1, keysP2: DEFAULT_KEYS_P2, deadzone: 0.35, stickCrouch: true, simpleMode: false, touchScale: 1, touchOpacity: 0.75, vibration: true },
  camera: { shake: 1, distance: 0 },
  accessibility: { reduceFlashes: false, highContrast: false, colorblind: 'nenhum', uiScale: 1, subtitles: true, subtitleSize: 1, announcer: true, announcerVoice: 'gravada', showInputs: false },
  guestName: '',
};

const KEY = 'az-settings-v1';

function merge<T>(base: T, over: unknown): T {
  if (!over || typeof over !== 'object' || Array.isArray(base)) return (over as T) ?? base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = b && typeof b === 'object' && !Array.isArray(b) ? merge(b, v) : v ?? b;
  }
  return out as T;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? merge(DEFAULT_SETTINGS, JSON.parse(raw)) : structuredClone(DEFAULT_SETTINGS);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* armazenamento indisponível */ }
}
