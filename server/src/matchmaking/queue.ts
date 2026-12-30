import type { Socket } from 'socket.io';
import type { FighterLoadout } from '@arena-zero/shared';
import type { KV } from '../services/kv';

export interface QueueEntry {
  socket: Socket;
  key: string;
  userId: string | null;
  name: string;
  rating: number;
  guest: boolean;
  loadout: FighterLoadout;
  ranked: boolean;
  joinedAt: number;
}

/**
 * Fila de partida rápida. Pareia jogadores por rating com janela que se amplia com a espera.
 * O tamanho da fila é publicado no KV (Redis) para monitoramento.
 */
export class MatchQueue {
  private entries: QueueEntry[] = [];
  private timer: NodeJS.Timeout;
  private statusTimer: NodeJS.Timeout;

  constructor(private kv: KV, private onPair: (a: QueueEntry, b: QueueEntry) => void) {
    this.timer = setInterval(() => this.process(), 500);
    this.statusTimer = setInterval(() => this.status(), 2000);
  }

  get size(): number { return this.entries.length; }

  has(socketId: string): boolean { return this.entries.some((e) => e.socket.id === socketId); }

  join(e: QueueEntry): void {
    this.entries = this.entries.filter((x) => x.socket.id !== e.socket.id && x.key !== e.key);
    this.entries.push(e);
    this.process();
    this.status();
  }

  leave(socketId: string): void {
    this.entries = this.entries.filter((x) => x.socket.id !== socketId);
  }

  private window(e: QueueEntry, now: number): number {
    const waited = (now - e.joinedAt) / 1000;
    return Math.min(1500, 150 + waited * 60);
  }

  process(): void {
    const now = Date.now();
    this.entries = this.entries.filter((e) => e.socket.connected);
    const sorted = [...this.entries].sort((a, b) => a.joinedAt - b.joinedAt);
    const used = new Set<string>();
    for (const a of sorted) {
      if (used.has(a.socket.id)) continue;
      let best: QueueEntry | null = null;
      let bestDiff = Infinity;
      for (const b of sorted) {
        if (b === a || used.has(b.socket.id) || b.key === a.key || b.ranked !== a.ranked) continue;
        const diff = Math.abs(a.rating - b.rating);
        if (diff <= Math.min(this.window(a, now), this.window(b, now)) && diff < bestDiff) { best = b; bestDiff = diff; }
      }
      if (best) {
        used.add(a.socket.id);
        used.add(best.socket.id);
        this.onPair(a, best);
      }
    }
    if (used.size) this.entries = this.entries.filter((e) => !used.has(e.socket.id));
  }

  private status(): void {
    const now = Date.now();
    void this.kv.set('stats:queue', String(this.entries.length), 10);
    for (const e of this.entries) {
      e.socket.emit('queue:status', { searching: true, waitingSec: Math.round((now - e.joinedAt) / 1000), playersInQueue: this.entries.length });
    }
  }

  close(): void {
    clearInterval(this.timer);
    clearInterval(this.statusTimer);
  }
}
