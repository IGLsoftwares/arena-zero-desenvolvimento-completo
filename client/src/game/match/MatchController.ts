import {
  AIBrain, AI_PROFILES, BTN, FRAME_MS, Simulation, buildFighterDef, cloneState, mirrorInput,
  type Difficulty, type FighterDef, type FighterLoadout, type MatchConfig, type SimEvent, type SimState,
} from '@arena-zero/shared';
import type { InputManager } from '../controls/InputManager';

export type MatchKind = 'arcade' | 'versus' | 'cpu' | 'training' | 'online' | 'survival';

/** Contrato comum entre partidas locais e online (a cena de luta só conhece isto). */
export interface MatchController {
  readonly kind: MatchKind;
  readonly defs: [FighterDef, FighterDef];
  readonly loadouts: [FighterLoadout, FighterLoadout];
  /** estado renderizado (atual) e anterior (para interpolar a 60 Hz em telas de 120/144 Hz) */
  readonly state: SimState;
  readonly prev: SimState | null;
  alpha: number;
  /** -1 = ambos locais (versus), 0/1 = índice do jogador local */
  readonly localIdx: number;
  paused: boolean;
  update(dtMs: number): SimEvent[];
  dispose(): void;
}

export type DummyMode = 'parado' | 'defender' | 'defender_agachado' | 'pular' | 'andar' | 'cpu' | 'gravacao' | 'aleatorio';

export interface TrainingOptions {
  dummy: DummyMode;
  cpuLevel: Difficulty;
  infiniteHp: boolean;
  infiniteEnergy: boolean;
  showHitboxes: boolean;
  showFrameData: boolean;
}

export interface LocalMatchOptions {
  kind: MatchKind;
  loadouts: [FighterLoadout, FighterLoadout];
  config: Partial<MatchConfig>;
  input: InputManager;
  /** controle de cada lado */
  sides: ['human' | 'ai' | 'human2' | 'dummy', 'human' | 'ai' | 'human2' | 'dummy'];
  difficulty?: Difficulty;
  seed?: number;
  training?: TrainingOptions;
}

/**
 * Partida local com passo fixo de 60 Hz (Arcade, contra CPU, Versus local, Treinamento).
 */
export class LocalMatch implements MatchController {
  readonly kind: MatchKind;
  readonly defs: [FighterDef, FighterDef];
  readonly loadouts: [FighterLoadout, FighterLoadout];
  readonly sim: Simulation;
  readonly localIdx: number;
  prev: SimState | null = null;
  alpha = 0;
  paused = false;
  private acc = 0;
  private ai: (AIBrain | null)[] = [null, null];
  training: TrainingOptions | null;
  /** gravação/reprodução de entradas (treinamento) */
  recording = false;
  private tape: number[] = [];
  private playhead = 0;
  private lastInputs: [number, number] = [0, 0];
  frameTimes: number[] = [];

  constructor(private o: LocalMatchOptions) {
    this.kind = o.kind;
    this.loadouts = o.loadouts;
    this.defs = [buildFighterDef(o.loadouts[0], 'a'), buildFighterDef(o.loadouts[1], 'b')];
    const cfg = o.kind === 'training' ? { ...o.config, infiniteTime: true, roundsToWin: 3 } : o.config;
    this.sim = new Simulation(this.defs, cfg, o.seed ?? (Math.random() * 1e9) >>> 0);
    this.training = o.training ?? null;
    o.sides.forEach((side, i) => {
      if (side === 'ai') this.ai[i] = new AIBrain(i as 0 | 1, AI_PROFILES[o.difficulty ?? 'normal'], this.defs, (Math.random() * 1e9) >>> 0);
    });
    if (this.training?.dummy === 'cpu') this.ai[1] = new AIBrain(1, AI_PROFILES[this.training.cpuLevel], this.defs, 7);
    this.localIdx = o.sides.filter((s) => s === 'human' || s === 'human2').length > 1 ? -1 : o.sides.indexOf('human');
    if (o.kind === 'training') {
      // treino começa direto na luta
      for (let i = 0; i < 400 && this.sim.state.phase !== 'fight'; i++) this.sim.step([0, 0]);
    }
  }

  get state(): SimState { return this.sim.state; }

  setTraining(t: Partial<TrainingOptions>): void {
    if (!this.training) return;
    Object.assign(this.training, t);
    this.ai[1] = this.training.dummy === 'cpu' ? new AIBrain(1, AI_PROFILES[this.training.cpuLevel], this.defs, 7) : null;
  }

  toggleRecording(): 'gravando' | 'pronto' {
    this.recording = !this.recording;
    if (this.recording) this.tape = [];
    this.playhead = 0;
    return this.recording ? 'gravando' : 'pronto';
  }

  get tapeLength(): number { return this.tape.length; }

  private sideInput(i: 0 | 1): number {
    const side = this.o.sides[i];
    const s = this.sim.state;
    if (side === 'human') return this.o.input.p1();
    if (side === 'human2') return this.o.input.p2();
    if (side === 'ai') return this.ai[i]!.think(s);
    // boneco de treinamento
    const t = this.training;
    if (!t) return 0;
    const f = s.fighters[i];
    switch (t.dummy) {
      case 'defender': return BTN.BLOCK;
      case 'defender_agachado': return BTN.BLOCK | BTN.CROUCH;
      case 'pular': return f.grounded && f.state === 'idle' ? BTN.JUMP : 0;
      case 'andar': return (Math.floor(s.frame / 90) % 2 ? BTN.LEFT : BTN.RIGHT);
      case 'cpu': return this.ai[1]?.think(s) ?? 0;
      case 'aleatorio': return (s.frame % 40 < 20 ? BTN.BLOCK : 0) | (s.frame % 120 > 100 ? BTN.BLOCK | BTN.CROUCH : 0);
      case 'gravacao': {
        if (this.recording || !this.tape.length) return 0;
        const bits = this.tape[this.playhead++ % this.tape.length];
        // a gravação é feita olhando para a direita; espelha se o boneco olha para a esquerda
        return f.facing === -1 ? mirrorInput(bits) : bits;
      }
      default: return 0;
    }
  }

  update(dtMs: number): SimEvent[] {
    const events: SimEvent[] = [];
    if (this.paused) return events;
    this.acc += Math.min(dtMs, 100);
    let steps = 0;
    while (this.acc >= FRAME_MS && steps < 5) {
      this.prev = cloneState(this.sim.state);
      const inputs: [number, number] = [this.sideInput(0), this.sideInput(1)];
      if (this.recording) {
        const f0 = this.sim.state.fighters[0];
        this.tape.push(f0.facing === -1 ? mirrorInput(inputs[0]) : inputs[0]);
        if (this.tape.length > 60 * 20) this.recording = false;
      }
      this.lastInputs = inputs;
      const t0 = performance.now();
      events.push(...this.sim.step(inputs));
      this.frameTimes.push(performance.now() - t0);
      if (this.frameTimes.length > 120) this.frameTimes.shift();
      if (this.training) this.applyTraining();
      this.acc -= FRAME_MS;
      steps++;
    }
    if (steps === 5) this.acc = 0;
    this.alpha = this.acc / FRAME_MS;
    return events;
  }

  get inputs(): [number, number] { return this.lastInputs; }

  private applyTraining(): void {
    const t = this.training!;
    const s = this.sim.state;
    for (const f of s.fighters) {
      const idle = f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || f.state === 'block';
      if (t.infiniteHp && idle && f.comboTaken === 0) f.hp = f.maxHp;
      if (t.infiniteHp && f.hp <= 1) f.hp = 1;
      if (t.infiniteEnergy) f.energy = 100;
    }
    if (s.phase !== 'fight') {
      // no treino nunca há fim de round
      s.phase = 'fight';
      s.fighters.forEach((f) => { f.ko = false; if (f.hp <= 0) f.hp = f.maxHp; });
    }
  }

  /** Reposiciona os lutadores (treino). */
  reset(): void {
    const s = this.sim.state;
    s.fighters.forEach((f, i) => {
      f.x = i === 0 ? -2 : 2; f.y = 0; f.z = 0; f.vx = f.vy = f.vz = 0;
      f.hp = f.maxHp; f.state = 'idle'; f.moveId = null; f.grounded = true; f.facing = i === 0 ? 1 : -1; f.stun = 0; f.comboTaken = 0; f.juggle = 0;
    });
    s.projectiles = [];
  }

  dispose(): void {}
}
