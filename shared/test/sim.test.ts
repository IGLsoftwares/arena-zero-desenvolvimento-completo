import { describe, expect, it } from 'vitest';
import {
  AIBrain, AI_PROFILES, BTN, CLASSES, ROSTER, Simulation, buildArcadeLadder, buildFighterDef,
  cloneState, validateCustomCharacter, DEFAULT_APPEARANCE, ABILITY_LIBRARY,
  type FighterDef, type SimEvent, type Difficulty, type ClassId,
} from '../src';

const def = (id: string, k = 'p') => buildFighterDef({ kind: 'roster', id }, k);

function newSim(a = 'tora', b = 'yuzuki', seed = 3): Simulation {
  return new Simulation([def(a, 'a'), def(b, 'b')], { roundsToWin: 2 }, seed);
}

function toFight(sim: Simulation): void {
  let n = 0;
  while (sim.state.phase !== 'fight' && n++ < 500) sim.step([0, 0]);
}

function run(sim: Simulation, frames: number, inputs: (f: number) => [number, number] = () => [0, 0]): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < frames; i++) ev.push(...sim.step(inputs(i)));
  return ev;
}

function place(sim: Simulation, x0: number, x1: number): void {
  const [a, b] = sim.state.fighters;
  a.x = x0; b.x = x1; a.z = 0; b.z = 0; a.facing = 1; b.facing = -1;
}

describe('simulação de combate', () => {
  it('passa pela introdução e entra na luta', () => {
    const sim = newSim();
    const ev = run(sim, 200);
    expect(ev.some((e) => e.t === 'fight')).toBe(true);
    expect(sim.state.phase).toBe('fight');
  });

  it('jab acerta à curta distância e gera evento de hit', () => {
    const sim = newSim();
    toFight(sim);
    place(sim, 0, 0.9);
    const hp = sim.state.fighters[1].hp;
    const ev = run(sim, 20, (f) => [f === 0 ? BTN.LIGHT : 0, 0]);
    expect(ev.some((e) => e.t === 'hit')).toBe(true);
    expect(sim.state.fighters[1].hp).toBeLessThan(hp);
  });

  it('defesa bloqueia golpes normais sem dano e baixo exige defesa agachada', () => {
    const sim = newSim();
    toFight(sim);
    place(sim, 0, 0.9);
    const hp = sim.state.fighters[1].hp;
    // segura defesa por alguns frames (fora da janela de parry)
    run(sim, 10, () => [0, BTN.BLOCK]);
    const ev = run(sim, 25, (f) => [f === 0 ? BTN.LIGHT : 0, BTN.BLOCK]);
    expect(ev.some((e) => e.t === 'block')).toBe(true);
    expect(sim.state.fighters[1].hp).toBe(hp);

    // golpe baixo contra defesa em pé acerta
    run(sim, 40, () => [0, BTN.BLOCK]);
    place(sim, 0, 0.9);
    const ev2 = run(sim, 25, (f) => [f === 0 ? (BTN.CROUCH | BTN.LIGHT) : (f < 3 ? BTN.CROUCH : 0), BTN.BLOCK]);
    expect(ev2.some((e) => e.t === 'hit')).toBe(true);

    // golpe baixo contra defesa agachada é bloqueado
    run(sim, 40, () => [0, BTN.BLOCK | BTN.CROUCH]);
    place(sim, 0, 0.9);
    const hp2 = sim.state.fighters[1].hp;
    const ev3 = run(sim, 25, (f) => [f === 0 ? (BTN.CROUCH | BTN.LIGHT) : BTN.CROUCH, BTN.BLOCK | BTN.CROUCH]);
    expect(ev3.some((e) => e.t === 'block')).toBe(true);
    expect(sim.state.fighters[1].hp).toBe(hp2);
  });

  it('parry: apertar defesa no instante do golpe atordoa o atacante', () => {
    const sim = newSim();
    toFight(sim);
    place(sim, 0, 0.9);
    const startup = sim.defs[0].moves[sim.defs[0].slots.L1!].startup;
    const ev = run(sim, 20, (f) => [f === 0 ? BTN.LIGHT : 0, f >= startup - 2 ? BTN.BLOCK : 0]);
    expect(ev.some((e) => e.t === 'parry')).toBe(true);
  });

  it('corrente L1 → L2 → L3 forma combo de 3 acertos', () => {
    const sim = newSim();
    toFight(sim);
    place(sim, 0, 0.85);
    const ev = run(sim, 60, (f) => [f % 4 === 0 && f < 30 ? BTN.LIGHT : 0, 0]);
    const hits = ev.filter((e) => e.t === 'hit') as Extract<SimEvent, { t: 'hit' }>[];
    expect(hits.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...hits.map((h) => h.combo))).toBeGreaterThanOrEqual(3);
  });

  it('projétil especial consome energia, viaja e acerta', () => {
    const sim = newSim();
    toFight(sim);
    place(sim, -2, 2);
    sim.state.fighters[0].energy = 50;
    const ev = run(sim, 90, (f) => [f === 0 ? BTN.S1 : 0, 0]);
    expect(ev.some((e) => e.t === 'projectile')).toBe(true);
    expect(ev.some((e) => e.t === 'hit' && e.projectile)).toBe(true);
    expect(sim.state.fighters[0].energy).toBeLessThan(50);
  });

  it('especial sem energia não sai', () => {
    const sim = newSim();
    toFight(sim);
    sim.state.fighters[0].energy = 0;
    const ev = run(sim, 30, (f) => [f === 0 ? BTN.S1 : 0, 0]);
    expect(ev.some((e) => e.t === 'projectile')).toBe(false);
  });

  it('golpe supremo: congela, inicia cinemática e causa dano alto', () => {
    const sim = newSim('tora', 'bram');
    toFight(sim);
    place(sim, 0, 1.2);
    sim.state.fighters[0].energy = 100;
    const hp = sim.state.fighters[1].hp;
    const ev = run(sim, 320, (f) => [f === 0 ? BTN.ULT : 0, 0]);
    expect(ev.some((e) => e.t === 'ultimateStart')).toBe(true);
    expect(ev.some((e) => e.t === 'cinematicStart')).toBe(true);
    expect(ev.some((e) => e.t === 'cinematicEnd')).toBe(true);
    expect(hp - sim.state.fighters[1].hp).toBeGreaterThan(200);
    expect(sim.state.fighters[0].energy).toBeLessThan(20);
  });

  it('supremo de feixe acerta várias vezes', () => {
    const sim = newSim('lyra', 'tora');
    toFight(sim);
    place(sim, -3, 1);
    sim.state.fighters[0].energy = 100;
    const ev = run(sim, 200, (f) => [f === 0 ? BTN.ULT : 0, 0]);
    expect(ev.filter((e) => e.t === 'hit').length).toBeGreaterThan(5);
  });

  it('arremesso funciona e pode ser escapado', () => {
    const sim = newSim();
    toFight(sim);
    place(sim, 0, 0.8);
    const hp = sim.state.fighters[1].hp;
    const ev = run(sim, 80, (f) => [f === 0 ? (BTN.BLOCK | BTN.LIGHT) : 0, 0]);
    expect(ev.some((e) => e.t === 'throw')).toBe(true);
    expect(sim.state.fighters[1].hp).toBeLessThan(hp);

    const sim2 = newSim();
    toFight(sim2);
    place(sim2, 0, 0.8);
    let grabbed = -1;
    const ev2: SimEvent[] = [];
    for (let f = 0; f < 60; f++) {
      const e = sim2.step([f === 0 ? (BTN.BLOCK | BTN.LIGHT) : 0, grabbed >= 0 && f === grabbed + 2 ? (BTN.BLOCK | BTN.LIGHT) : 0]);
      if (grabbed < 0 && e.some((x) => x.t === 'throw')) grabbed = f;
      ev2.push(...e);
    }
    expect(ev2.some((e) => e.t === 'throwTech')).toBe(true);
  });

  it('esquiva lateral faz um golpe linear errar', () => {
    const sim = newSim();
    toFight(sim);
    place(sim, 0, 0.95);
    const hp = sim.state.fighters[1].hp;
    // B esquiva para dentro; A ataca quando B já saiu da linha
    const ev = run(sim, 40, (f) => [f === 9 ? BTN.HEAVY : 0, f === 0 ? (BTN.DODGE | BTN.UP) : 0]);
    expect(ev.some((e) => e.t === 'dodge')).toBe(true);
    expect(sim.state.fighters[1].hp).toBe(hp);
  });

  it('nocaute encerra o round e duas vitórias encerram a partida', () => {
    const sim = newSim();
    toFight(sim);
    sim.state.fighters[1].hp = 1;
    place(sim, 0, 0.9);
    const ev = run(sim, 30, (f) => [f === 0 ? BTN.LIGHT : 0, 0]);
    expect(ev.some((e) => e.t === 'ko')).toBe(true);
    expect(sim.state.phase).toBe('roundEnd');
    run(sim, 400);
    expect(sim.state.round).toBe(2);
    toFight(sim);
    sim.state.fighters[1].hp = 1;
    place(sim, 0, 0.9);
    run(sim, 30, (f) => [f === 0 ? BTN.LIGHT : 0, 0]);
    run(sim, 500);
    expect(sim.state.winner).toBe(0);
    expect(sim.state.over).toBe(true);
  });

  it('tempo esgotado decide pela vida restante', () => {
    const sim = new Simulation([def('tora', 'a'), def('nox', 'b')], { roundSeconds: 30, roundsToWin: 1 }, 1);
    toFight(sim);
    sim.state.fighters[0].hp -= 100;
    const ev = run(sim, 30 * 60 + 5);
    expect(ev.some((e) => e.t === 'timeOver')).toBe(true);
    run(sim, 600);
    expect(sim.state.winner).toBe(1);
  });

  it('é determinística e suporta rollback (snapshot/restore)', () => {
    const inputs: [number, number][] = [];
    let x = 99;
    for (let i = 0; i < 2400; i++) {
      x = (x * 1103515245 + 12345) >>> 0;
      const a = x & 0x3fff; x = (x * 1103515245 + 12345) >>> 0;
      inputs.push([a & ~(BTN.LEFT | BTN.UP), x & 0x3fff & ~(BTN.RIGHT | BTN.DOWN)]);
    }
    const s1 = newSim('suzu', 'nox', 42);
    const s2 = newSim('suzu', 'nox', 42);
    for (const i of inputs) { s1.step(i); s2.step(i); }
    expect(JSON.stringify(s1.state)).toBe(JSON.stringify(s2.state));

    const s3 = newSim('lyra', 'bram', 5);
    for (let i = 0; i < 1200; i++) s3.step(inputs[i]);
    const snap = cloneState(s3.state);
    for (let i = 1200; i < 1800; i++) s3.step(inputs[i]);
    const ref = JSON.stringify(s3.state);
    s3.restore(snap);
    for (let i = 1200; i < 1800; i++) s3.step(inputs[i]);
    expect(JSON.stringify(s3.state)).toBe(ref);
  });

  it('IA contra IA completa partidas em todas as dificuldades sem estados inválidos', () => {
    const diffs: Difficulty[] = ['facil', 'normal', 'dificil', 'extremo'];
    for (const d of diffs) {
      for (const [a, b] of [['tora', 'yuzuki'], ['lyra', 'nox'], ['bram', 'suzu'], ['nullis', 'tora']]) {
        const defs: [FighterDef, FighterDef] = [def(a, 'a'), def(b, 'b')];
        const sim = new Simulation(defs, { roundsToWin: 2 }, 11);
        const ai0 = new AIBrain(0, AI_PROFILES[d], defs, 1);
        const ai1 = new AIBrain(1, AI_PROFILES[d], defs, 2);
        let hits = 0;
        for (let i = 0; i < 60 * 60 * 6 && !sim.state.over; i++) {
          const ev = sim.step([ai0.think(sim.state), ai1.think(sim.state)]);
          hits += ev.filter((e) => e.t === 'hit').length;
          for (const f of sim.state.fighters) {
            expect(Number.isFinite(f.x + f.y + f.z + f.hp + f.energy)).toBe(true);
            expect(Math.abs(f.x)).toBeLessThanOrEqual(8.5 + 1e-9);
          }
        }
        expect(sim.state.over).toBe(true);
        expect(hits).toBeGreaterThan(5);
      }
    }
  }, 60000);

  it('IA difícil vence a IA fácil na maioria das partidas', () => {
    let wins = 0;
    for (let i = 0; i < 8; i++) {
      const defs: [FighterDef, FighterDef] = [def('tora', 'a'), def('tora', 'b')];
      const sim = new Simulation(defs, { roundsToWin: 2 }, i + 1);
      const strong = new AIBrain(0, AI_PROFILES.dificil, defs, i * 7 + 1);
      const weak = new AIBrain(1, AI_PROFILES.facil, defs, i * 13 + 3);
      for (let k = 0; k < 60 * 60 * 6 && !sim.state.over; k++) sim.step([strong.think(sim.state), weak.think(sim.state)]);
      if (sim.state.winner === 0) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(6);
  }, 60000);
});

describe('personagens', () => {
  it('todo o elenco gera definições com todos os slots', () => {
    for (const r of ROSTER) {
      const d = def(r.id);
      for (const slot of ['L1', 'L2', 'L3', 'H', 'CL', 'CH', 'AL', 'AH', 'THROW', 'S1', 'S2', 'S3', 'ULT'] as const) {
        expect(d.slots[slot], `${r.id} ${slot}`).toBeTruthy();
        expect(d.moves[d.slots[slot]!]).toBeTruthy();
      }
    }
  });

  it('personagens criados: validação e todas as combinações de classe/estilo/habilidade', () => {
    for (const cls of Object.keys(CLASSES) as ClassId[]) {
      const c = CLASSES[cls];
      for (const st of c.styles) {
        for (const ult of c.ultimatePool) {
          const ch = validateCustomCharacter({ name: 'Teste!!<script>', classId: cls, style: st.id, element: 'ice', abilities: c.abilityPool.slice(0, 3), ultimate: ult, appearance: DEFAULT_APPEARANCE });
          expect(ch.name).toBe('Testescript');
          const d = buildFighterDef({ kind: 'custom', character: ch });
          expect(Object.keys(d.moves).length).toBeGreaterThan(12);
        }
      }
      for (const a of c.abilityPool) expect(ABILITY_LIBRARY[a], a).toBeTruthy();
    }
    // entrada malformada vira valores seguros
    const bad = validateCustomCharacter({ classId: 'mago', abilities: ['nope', 'investida'], ultimate: 'x', appearance: { height: 99, skin: 'red' } });
    expect(bad.abilities.every((a) => CLASSES.mago.abilityPool.includes(a))).toBe(true);
    expect(bad.appearance.height).toBeLessThanOrEqual(1.12);
    expect(bad.appearance.skin).toMatch(/^#/);
    expect(() => validateCustomCharacter({ classId: 'hacker' })).toThrow();
  });

  it('escada do Arcade tem 6 lutas com chefe final', () => {
    const l = buildArcadeLadder('tora', 'normal', 123);
    expect(l).toHaveLength(6);
    expect(l[5].boss).toBe(true);
    expect(l.slice(0, 5).every((s) => s.opponentId !== 'tora')).toBe(true);
    expect(l[4].opponentId).toBe('yuzuki');
  });
});
