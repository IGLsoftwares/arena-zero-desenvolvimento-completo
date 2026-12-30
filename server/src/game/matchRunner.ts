import { randomBytes, randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io';
import {
  NET, Simulation, buildFighterDef, sanitizeInput, type FighterLoadout, type MatchStart, type PlayerPublic,
} from '@arena-zero/shared';
import { log, metrics } from '../services/logger';
import { InputTimeline } from './inputTimeline';

export interface MatchPlayerInfo {
  /** chave estável do jogador: id do usuário ou id de convidado */
  key: string;
  userId: string | null;
  name: string;
  rating: number;
  guest: boolean;
  loadout: FighterLoadout;
}

interface Seat extends MatchPlayerInfo {
  socket: Socket | null;
  token: string;
  timeline: InputTimeline;
  late: number;
  violations: number;
  budget: number;
  budgetAt: number;
  disconnectedAt: number | null;
}

export interface MatchOptions {
  players: [MatchPlayerInfo, MatchPlayerInfo];
  arenaId: string;
  ranked: boolean;
  mode: 'quick' | 'room';
  tickScale: number;
  graceMs: number;
  seed?: number;
  onFinish: (m: MatchRunner, winner: number, reason: 'normal' | 'forfeit' | 'disconnect' | 'aborted') => void;
}

/**
 * Executa uma partida no servidor: a simulação compartilhada é a única fonte de verdade.
 * Clientes enviam só entradas; o servidor valida, aplica no frame correto e transmite snapshots.
 */
export class MatchRunner {
  readonly id = randomUUID();
  readonly sim: Simulation;
  readonly seats: [Seat, Seat];
  readonly seed: number;
  readonly createdAt = Date.now();
  finished = false;
  paused = false;
  private pauseDeadline = 0;
  private loop: NodeJS.Timeout | null = null;
  private graceTimer: NodeJS.Timeout | null = null;
  private t0 = 0;
  private framesDone = 0;

  constructor(readonly opts: MatchOptions) {
    this.seed = opts.seed ?? (randomBytes(4).readUInt32LE(0) || 1);
    const defs = [buildFighterDef(opts.players[0].loadout, 'a'), buildFighterDef(opts.players[1].loadout, 'b')] as const;
    this.sim = new Simulation([defs[0], defs[1]], { arenaId: opts.arenaId, roundsToWin: 2, roundSeconds: 99 }, this.seed);
    const seat = (p: MatchPlayerInfo): Seat => ({
      ...p, socket: null, token: randomBytes(18).toString('base64url'), timeline: new InputTimeline(),
      late: 0, violations: 0, budget: NET.MAX_INPUTS_PER_SEC, budgetAt: Date.now(), disconnectedAt: null,
    });
    this.seats = [seat(opts.players[0]), seat(opts.players[1])];
  }

  get frame(): number { return this.sim.state.frame; }

  startPayload(idx: 0 | 1, includeState = false): MatchStart {
    const pub = (s: Seat): PlayerPublic => ({ name: s.name, rating: s.rating, guest: s.guest });
    return {
      matchId: this.id,
      you: idx,
      loadouts: [this.seats[0].loadout, this.seats[1].loadout],
      players: [pub(this.seats[0]), pub(this.seats[1])],
      config: this.sim.state.config,
      seed: this.seed,
      serverFrame: this.frame,
      reconnectToken: this.seats[idx].token,
      ranked: this.opts.ranked,
      state: includeState ? this.sim.snapshot() : undefined,
    };
  }

  start(): void {
    metrics.matchesStarted++;
    metrics.activeMatches++;
    for (const i of [0, 1] as const) this.seats[i].socket?.emit('match:start', this.startPayload(i));
    this.t0 = performance.now();
    this.framesDone = 0;
    this.loop = setInterval(() => this.pump(), 4);
    log.info('match', 'partida iniciada', { id: this.id, p1: this.seats[0].name, p2: this.seats[1].name, ranked: this.opts.ranked });
  }

  seatOf(socket: Socket): 0 | 1 | -1 {
    if (this.seats[0].socket?.id === socket.id) return 0;
    if (this.seats[1].socket?.id === socket.id) return 1;
    return -1;
  }

  attach(idx: 0 | 1, socket: Socket): void {
    const s = this.seats[idx];
    s.socket = socket;
    if (s.disconnectedAt !== null) {
      s.disconnectedAt = null;
      if (this.seats.every((x) => x.disconnectedAt === null)) this.resume();
    }
  }

  detach(idx: 0 | 1): void {
    const s = this.seats[idx];
    if (this.finished) { s.socket = null; return; }
    s.socket = null;
    s.disconnectedAt = Date.now();
    this.pause(idx);
  }

  private pause(who: number): void {
    this.paused = true;
    this.pauseDeadline = Date.now() + this.opts.graceMs;
    for (const s of this.seats) s.socket?.emit('match:paused', { who, deadline: this.pauseDeadline });
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = setTimeout(() => {
      if (!this.paused || this.finished) return;
      const gone = this.seats.map((s) => s.disconnectedAt !== null);
      if (gone[0] && gone[1]) this.finish(2, 'aborted');
      else this.finish(gone[0] ? 1 : 0, 'disconnect');
    }, this.opts.graceMs);
    log.info('match', 'partida pausada (desconexão)', { id: this.id, who });
  }

  private resume(): void {
    this.paused = false;
    if (this.graceTimer) { clearTimeout(this.graceTimer); this.graceTimer = null; }
    // reancora o relógio para não "recuperar" os frames do período pausado
    this.t0 = performance.now() - (this.framesDone * 1000) / (60 * this.opts.tickScale);
    for (const s of this.seats) s.socket?.emit('match:resumed');
    log.info('match', 'partida retomada', { id: this.id });
  }

  /** Recebe uma entrada [frame, bits] de um assento. Retorna false em violação. */
  onInput(idx: 0 | 1, payload: unknown): boolean {
    const s = this.seats[idx];
    const now = Date.now();
    s.budget = Math.min(NET.MAX_INPUTS_PER_SEC, s.budget + ((now - s.budgetAt) / 1000) * NET.MAX_INPUTS_PER_SEC);
    s.budgetAt = now;
    if (s.budget < 1) { metrics.inputsRejected++; metrics.inputsRejectedBy.rate++; return this.violation(s); }
    s.budget -= 1;
    if (!Array.isArray(payload) || payload.length !== 2 || !Number.isInteger(payload[0])) { metrics.inputsRejected++; metrics.inputsRejectedBy.malformed++; return this.violation(s); }
    const frame = payload[0] as number;
    const bits = sanitizeInput(payload[1]);
    const cur = this.frame;
    if (frame > cur + NET.MAX_INPUT_AHEAD) { metrics.inputsRejected++; metrics.inputsRejectedBy.ahead++; return this.violation(s); }
    if (frame < cur - NET.MAX_INPUT_AGE) { metrics.inputsRejected++; metrics.inputsRejectedBy.late++; return true; }
    if (frame <= cur) { s.late++; s.timeline.put(cur + 1, bits); }
    else s.timeline.put(frame, bits);
    return true;
  }

  private violation(s: Seat): boolean {
    s.violations++;
    if (s.violations > 300) {
      log.warn('match', 'jogador desconectado por violações de entrada', { id: this.id, name: s.name });
      s.socket?.disconnect(true);
    }
    return false;
  }

  private pump(): void {
    if (this.finished || this.paused) return;
    const due = Math.floor(((performance.now() - this.t0) * 60 * this.opts.tickScale) / 1000);
    let steps = 0;
    while (this.framesDone < due && steps < 8) {
      this.tick();
      this.framesDone++;
      steps++;
      if (this.finished || this.paused) return;
    }
    if (due - this.framesDone > 8) {
      // servidor sobrecarregado: descarta o atraso para não acelerar a partida
      metrics.tickOverruns++;
      this.framesDone = due;
    }
  }

  private tick(): void {
    const next = this.frame + 1;
    const inputs: [number, number] = [this.seats[0].timeline.valueAt(next), this.seats[1].timeline.valueAt(next)];
    this.sim.step(inputs);
    const st = this.sim.state;
    if (st.frame % NET.SNAPSHOT_EVERY === 0 || st.over) this.broadcast();
    if (st.over) this.finish(st.winner, 'normal');
  }

  private broadcast(): void {
    const st = this.sim.state;
    const ack: [number, number] = [this.seats[0].timeline.lastFrame, this.seats[1].timeline.lastFrame];
    const ib: [number, number] = [this.seats[0].timeline.current(), this.seats[1].timeline.current()];
    for (const s of this.seats) {
      if (!s.socket) continue;
      s.socket.volatile.emit('s', { f: st.frame, st, ack, ib, late: s.late });
      s.late = 0;
    }
  }

  forfeit(idx: 0 | 1): void {
    if (this.finished) return;
    this.finish(1 - idx, 'forfeit');
  }

  finish(winner: number, reason: 'normal' | 'forfeit' | 'disconnect' | 'aborted'): void {
    if (this.finished) return;
    this.finished = true;
    if (this.loop) clearInterval(this.loop);
    if (this.graceTimer) clearTimeout(this.graceTimer);
    metrics.activeMatches--;
    metrics.matchesFinished++;
    log.info('match', 'partida encerrada', { id: this.id, winner, reason, frames: this.frame });
    this.opts.onFinish(this, winner, reason);
  }

  stop(): void {
    if (this.loop) clearInterval(this.loop);
    if (this.graceTimer) clearTimeout(this.graceTimer);
  }
}
