import {
  FRAME_MS, NET, Simulation, buildFighterDef, cloneState,
  type FighterDef, type FighterLoadout, type MatchStart, type SimEvent, type SimState, type Snapshot,
} from '@arena-zero/shared';
import type { InputManager } from '../controls/InputManager';
import type { NetClient } from '../multiplayer/NetClient';
import type { MatchController } from './MatchController';

/**
 * Partida online com servidor autoritativo + predição/rollback no cliente.
 *
 * - O cliente marca cada entrada com o frame em que o servidor deve aplicá-la (frame estimado + antecedência).
 * - Localmente, simula à frente usando as próprias entradas e repetindo a última entrada conhecida do adversário.
 * - A cada snapshot, restaura o estado autoritativo e ressimula os frames seguintes (reconciliação).
 * - Correções visuais são suavizadas para evitar "teleportes".
 */
export class OnlineMatch implements MatchController {
  readonly kind = 'online' as const;
  readonly defs: [FighterDef, FighterDef];
  readonly loadouts: [FighterLoadout, FighterLoadout];
  readonly localIdx: 0 | 1;
  readonly sim: Simulation;
  prev: SimState | null = null;
  alpha = 0;
  paused = false;
  /** atraso de entrada em frames (antecedência das entradas) */
  lead: number = NET.MIN_INPUT_LEAD + 2;
  /** deslocamentos visuais que decaem após correções */
  readonly offsets = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  private localFrame: number;
  private history = new Map<number, number>();
  private lastSentBits = -1;
  private lastSentFrame = 0;
  private oppInput = 0;
  private seen = new Set<string>();
  private seenQueue: string[] = [];
  private lateQuiet = 0;
  corrections = 0;
  confirmedFrame = 0;
  private unsub: (() => void)[] = [];
  private pendingEvents: SimEvent[] = [];

  constructor(private net: NetClient, start: MatchStart, private input: InputManager) {
    this.localIdx = start.you;
    this.loadouts = start.loadouts;
    this.defs = [buildFighterDef(start.loadouts[0], 'a'), buildFighterDef(start.loadouts[1], 'b')];
    this.sim = new Simulation(this.defs, start.config, start.seed);
    if (start.state) this.sim.restore(start.state);
    const oneWay = net.rtt / 2 / FRAME_MS;
    this.localFrame = Math.max(this.sim.state.frame, start.serverFrame + oneWay) + this.lead;
    this.confirmedFrame = this.sim.state.frame;
    this.unsub.push(net.on('snapshot', (s) => this.onSnapshot(s)));
    this.unsub.push(net.on('paused', () => { this.paused = true; }));
    this.unsub.push(net.on('resumed', () => { this.paused = false; }));
  }

  get state(): SimState { return this.sim.state; }

  private eventKey(e: SimEvent): string {
    const any = e as Record<string, unknown>;
    return `${e.t}:${e.f}:${any.fighter ?? any.attacker ?? any.defender ?? any.id ?? any.owner ?? ''}`;
  }

  private collect(events: SimEvent[]): void {
    for (const e of events) {
      const k = this.eventKey(e);
      if (this.seen.has(k)) continue;
      this.seen.add(k);
      this.seenQueue.push(k);
      if (this.seenQueue.length > 600) this.seen.delete(this.seenQueue.shift()!);
      this.pendingEvents.push(e);
    }
  }

  private inputAt(frame: number): number {
    let f = frame;
    while (f > frame - 120) {
      const v = this.history.get(f);
      if (v !== undefined) return v;
      f--;
    }
    return 0;
  }

  private stepPredicted(): void {
    const s = this.sim.state;
    const f = s.frame + 1;
    const mine = this.inputAt(f);
    const inputs: [number, number] = this.localIdx === 0 ? [mine, this.oppInput] : [this.oppInput, mine];
    this.collect(this.sim.step(inputs));
  }

  private onSnapshot(snap: Snapshot): void {
    if (snap.f < this.confirmedFrame) return;
    this.confirmedFrame = snap.f;
    this.oppInput = snap.ib[1 - this.localIdx];
    // ajuste de antecedência pelas entradas atrasadas reportadas pelo servidor
    if (snap.late > 0) { this.lead = Math.min(NET.MAX_INPUT_LEAD, this.lead + 1); this.lateQuiet = 0; }
    else if (++this.lateQuiet > 100 && this.lead > NET.MIN_INPUT_LEAD + 1) { this.lead--; this.lateQuiet = 0; }
    // reconciliação: guarda posições previstas, restaura e ressimula até o frame atual
    const before = this.sim.state.fighters.map((f) => ({ x: f.x, y: f.y, z: f.z }));
    const target = this.sim.state.frame;
    this.sim.restore(snap.st);
    let guard = 0;
    while (this.sim.state.frame < target && guard++ < 90) this.stepPredicted();
    this.sim.state.fighters.forEach((f, i) => {
      const dx = before[i].x - f.x, dy = before[i].y - f.y, dz = before[i].z - f.z;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 0.02) this.corrections++;
      if (Math.abs(dx) < 1.5) { this.offsets[i].x += dx; this.offsets[i].y += dy; this.offsets[i].z += dz; }
    });
    // corrige o relógio local se ficou muito longe do servidor
    const desired = snap.f + this.net.rtt / 2 / FRAME_MS + this.lead;
    if (Math.abs(this.localFrame - desired) > 6) this.localFrame = desired;
    else this.localFrame += (desired - this.localFrame) * 0.05;
    for (const k of [...this.history.keys()]) if (k < snap.f - 60) this.history.delete(k);
  }

  update(dtMs: number): SimEvent[] {
    if (this.paused || this.sim.state.over) {
      const e = this.pendingEvents; this.pendingEvents = []; return e;
    }
    this.localFrame += Math.min(dtMs, 100) / FRAME_MS;
    const want = Math.floor(this.localFrame);
    // amostra e envia a entrada do frame atual
    while (this.lastSentFrame < want) {
      this.lastSentFrame++;
      const bits = this.input.p1();
      this.history.set(this.lastSentFrame, bits);
      if (bits !== this.lastSentBits || this.lastSentFrame % 6 === 0) {
        this.net.sendInput(this.lastSentFrame, bits);
        this.lastSentBits = bits;
      }
    }
    // predição: a simulação local avança até o frame atual menos a antecedência
    // simula até o frame das entradas mais recentes (resposta imediata ao jogador local)
    const predTarget = want;
    let n = 0;
    while (this.sim.state.frame < predTarget && n < 8) {
      this.prev = cloneState(this.sim.state);
      this.stepPredicted();
      n++;
    }
    this.alpha = this.localFrame - want;
    const decay = Math.exp(-dtMs / 70);
    for (const o of this.offsets) { o.x *= decay; o.y *= decay; o.z *= decay; }
    const e = this.pendingEvents;
    this.pendingEvents = [];
    return e;
  }

  forfeit(): void { this.net.forfeit(); }

  dispose(): void { this.unsub.forEach((u) => u()); }
}
