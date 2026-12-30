/**
 * Ponte entre a cena 3D e a interface React do combate.
 * A cena escreve o estado a cada frame; o HUD lê em ~30 Hz (evita re-render a 60/144 Hz).
 */
export interface FighterHud {
  name: string;
  title: string;
  color: string;
  hp: number;
  maxHp: number;
  /** vida "atrasada" para a barra de dano vermelha */
  lag: number;
  energy: number;
  guard: number;
  guardMax: number;
  wins: number;
  combo: number;
  comboDamage: number;
  cooldowns: [number, number, number];
  specialCosts: [number, number, number];
  specialNames: [string, string, string];
  ultName: string;
  awakened: boolean;
  canAwaken: boolean;
  shield: number;
  portrait: string;
  classId: string;
}

export interface HudState {
  fighters: [FighterHud, FighterHud];
  timer: number;
  infinite: boolean;
  round: number;
  roundsToWin: number;
  phase: string;
  localIdx: number;
  ping?: number;
  online: boolean;
  fps: number;
  training?: { frameData: string[]; recording: boolean; tape: number };
}

export interface Announcement {
  id: number;
  text: string;
  sub?: string;
  kind: 'round' | 'fight' | 'ko' | 'info' | 'combo' | 'ult' | 'win' | 'lose' | 'small';
  side?: number;
  color?: string;
}

type Listener = () => void;

export class HudBus {
  state: HudState | null = null;
  announcements: Announcement[] = [];
  private listeners = new Set<Listener>();
  private annListeners = new Set<(a: Announcement) => void>();
  private nextId = 1;
  private last = 0;

  subscribe(fn: Listener): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  onAnnounce(fn: (a: Announcement) => void): () => void { this.annListeners.add(fn); return () => this.annListeners.delete(fn); }

  publish(s: HudState, now: number, force = false): void {
    this.state = s;
    if (!force && now - this.last < 33) return;
    this.last = now;
    this.listeners.forEach((l) => l());
  }

  announce(a: Omit<Announcement, 'id'>): void {
    const full = { ...a, id: this.nextId++ };
    this.annListeners.forEach((l) => l(full));
  }
}
