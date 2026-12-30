import { describe, expect, it } from 'vitest';
import { BTN, Simulation, buildFighterDef, type SimEvent } from '../src';

const def = (id: string, k: string) => buildFighterDef({ kind: 'roster', id }, k);
function sim(a = 'tora', b = 'yuzuki'): Simulation {
  const s = new Simulation([def(a, 'a'), def(b, 'b')], { roundsToWin: 2 }, 5);
  let n = 0;
  while (s.state.phase !== 'fight' && n++ < 400) s.step([0, 0]);
  return s;
}
function place(s: Simulation, x0: number, x1: number) {
  const [a, b] = s.state.fighters;
  a.x = x0; b.x = x1; a.z = b.z = 0; a.facing = 1; b.facing = -1;
}
function run(s: Simulation, n: number, f: (i: number) => [number, number]): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < n; i++) ev.push(...s.step(f(i)));
  return ev;
}
const moveIds = (ev: SimEvent[], fighter = 0) => ev.filter((e): e is Extract<SimEvent, { t: 'move' }> => e.t === 'move' && e.fighter === fighter).map((e) => e.moveId);

describe('movimentação avançada', () => {
  it('toque duplo para frente faz dash e corrida; para trás faz backdash', () => {
    const s = sim();
    place(s, -3, 3);
    const ev = run(s, 20, (i) => [i === 0 || i === 3 || i > 3 ? BTN.RIGHT : 0, 0]);
    expect(ev.some((e) => e.t === 'dash' && e.fighter === 0)).toBe(true);
    expect(s.state.fighters[0].state).toBe('run');
    const s2 = sim();
    place(s2, 0, 3);
    const x0 = s2.state.fighters[0].x;
    run(s2, 25, (i) => [i === 0 || i === 3 ? BTN.LEFT : 0, 0]);
    expect(s2.state.fighters[0].x).toBeLessThan(x0 - 0.8);
  });

  it('salto duplo (assassino) e dash aéreo', () => {
    const s = sim('nox', 'tora');
    place(s, -2, 3);
    const ev = run(s, 40, (i) => [i === 0 || i === 14 ? BTN.JUMP : i === 24 ? BTN.DODGE | BTN.RIGHT : BTN.RIGHT, 0]);
    expect(ev.some((e) => e.t === 'airJump')).toBe(true);
    expect(ev.some((e) => e.t === 'dash' && Math.abs(e.dir) === 2)).toBe(true);
    // Tora (lutador) não tem salto duplo
    const t = sim('tora', 'nox');
    const ev2 = run(t, 30, (i) => [i === 0 || i === 14 ? BTN.JUMP : 0, 0]);
    expect(ev2.some((e) => e.t === 'airJump')).toBe(false);
  });

  it('rolamento para frente atravessa o adversário', () => {
    const s = sim();
    place(s, 0, 0.8);
    run(s, 26, (i) => [i === 0 ? BTN.DODGE | BTN.RIGHT : 0, 0]);
    expect(s.state.fighters[0].x).toBeGreaterThan(s.state.fighters[1].x - 0.2);
  });
});

describe('ataques de comando e carregados', () => {
  it('frente+leve = chute fraco, trás+pesado = lançador, frente+pesado = golpe de surpresa', () => {
    const s = sim();
    place(s, -3, 3);
    const ev = run(s, 140, (i) => [i === 0 ? BTN.RIGHT | BTN.LIGHT : i === 40 ? BTN.LEFT | BTN.HEAVY : i === 90 ? BTN.RIGHT | BTN.HEAVY : 0, 0]);
    const ids = moveIds(ev);
    expect(ids.some((m) => m.endsWith('_FL'))).toBe(true);
    expect(ids.some((m) => m.endsWith('_BH'))).toBe(true);
    expect(ids.some((m) => m.endsWith('_FH'))).toBe(true);
  });

  it('segurar o pesado carrega o golpe e quebra a guarda mais rápido', () => {
    const s = sim();
    place(s, 0, 1.0);
    const ev = run(s, 80, (i) => [i < 30 ? BTN.HEAVY : 0, BTN.BLOCK]);
    expect(ev.some((e) => e.t === 'charge')).toBe(true);
    expect(moveIds(ev).some((m) => m.endsWith('_CHG'))).toBe(true);
    expect(s.state.fighters[1].guard).toBeLessThan(s.defs[1].stats.guardMax - 50);
  });

  it('lançador + cancelamento em pulo permite combo aéreo', () => {
    const s = sim();
    place(s, 0, 0.85);
    const ev = run(s, 70, (i) => [i === 0 ? BTN.LEFT | BTN.HEAVY : i >= 12 && i < 15 ? BTN.JUMP : i === 24 || i === 32 ? BTN.LIGHT : 0, 0]);
    const hits = ev.filter((e): e is Extract<SimEvent, { t: 'hit' }> => e.t === 'hit' && e.attacker === 0);
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...hits.map((h) => h.combo))).toBeGreaterThanOrEqual(2);
  });
});

describe('defesa avançada', () => {
  it('esquiva perfeita deixa o atacante em câmera lenta e dá energia', () => {
    const s = sim();
    place(s, 0, 0.9);
    const e0 = s.state.fighters[1].energy;
    const startup = s.defs[0].moves[s.defs[0].slots.H!].startup;
    const ev = run(s, 30, (i) => [i === 0 ? BTN.HEAVY : 0, i === startup - 1 ? BTN.DODGE | BTN.UP : 0]);
    expect(ev.some((e) => e.t === 'perfectDodge')).toBe(true);
    expect(s.state.fighters[1].energy).toBeGreaterThan(e0 + 10);
  });

  it('contra de guarda durante o bloqueio custa energia e empurra o atacante', () => {
    const s = sim();
    place(s, 0, 0.9);
    s.state.fighters[1].energy = 60;
    run(s, 8, () => [0, BTN.BLOCK]);
    let blocked = -1;
    const ev: SimEvent[] = [];
    for (let i = 0; i < 40; i++) {
      const e = s.step([i === 0 ? BTN.HEAVY : 0, BTN.BLOCK | (blocked >= 0 && i === blocked + 2 ? BTN.DODGE : 0)]);
      if (blocked < 0 && e.some((x) => x.t === 'block')) blocked = i;
      ev.push(...e);
    }
    expect(ev.some((e) => e.t === 'guardCancel')).toBe(true);
    expect(s.state.fighters[1].energy).toBeLessThan(60);
  });

  it('guarda aérea bloqueia golpes no ar', () => {
    const s = sim();
    place(s, 0, 1.0);
    const ev = run(s, 40, (i) => [i === 0 ? BTN.JUMP : i === 9 ? BTN.LIGHT : 0, i === 0 ? BTN.JUMP : i > 4 ? BTN.BLOCK : 0]);
    expect(ev.some((e) => e.t === 'block' && e.defender === 1)).toBe(true);
  });

  it('rolamento de recuperação ao cair encurta o tempo no chão', () => {
    const s = sim();
    place(s, 0, 0.9);
    let teched = false;
    for (let i = 0; i < 90; i++) {
      const f1 = s.state.fighters[1];
      const near = f1.state === 'knockback' && f1.vy < 0 && f1.y < 0.5;
      const e = s.step([i === 0 ? BTN.CROUCH | BTN.HEAVY : i < 3 ? BTN.CROUCH : 0, near ? BTN.DODGE : 0]);
      if (e.some((x) => x.t === 'tech')) teched = true;
    }
    expect(teched).toBe(true);
  });
});

describe('agarrões', () => {
  it('segurar para trás arremessa para trás (troca de lado)', () => {
    const s = sim();
    place(s, 0, 0.8);
    run(s, 70, (i) => [i === 0 ? BTN.BLOCK | BTN.LIGHT : i < 40 ? BTN.LEFT : 0, 0]);
    expect(s.state.fighters[1].x).toBeLessThan(s.state.fighters[0].x);
  });

  it('agarrão aéreo funciona contra adversário no ar', () => {
    const s = sim();
    place(s, 0, 0.9);
    const ev = run(s, 60, (i) => [i === 0 ? BTN.JUMP : i === 12 ? BTN.BLOCK | BTN.LIGHT : 0, i === 0 ? BTN.JUMP : 0]);
    expect(ev.some((e) => e.t === 'throw')).toBe(true);
  });

  it('agarrão especial do wrestler não pode ser escapado', () => {
    const s = sim('gael', 'tora');
    place(s, 0, 1.3);
    s.state.fighters[0].energy = 60;
    let grabbed = -1;
    const ev: SimEvent[] = [];
    for (let i = 0; i < 80; i++) {
      const e = s.step([i === 0 ? BTN.S1 : 0, grabbed >= 0 && i === grabbed + 2 ? BTN.BLOCK | BTN.LIGHT : 0]);
      if (grabbed < 0 && e.some((x) => x.t === 'throw')) grabbed = i;
      ev.push(...e);
    }
    expect(grabbed).toBeGreaterThanOrEqual(0);
    expect(ev.some((e) => e.t === 'throwTech')).toBe(false);
    expect(s.state.fighters[1].hp).toBeLessThan(s.state.fighters[1].maxHp - 120);
  });
});

describe('energia e despertar', () => {
  it('despertar (Esp.1 + Esp.2) exige vida baixa, consome energia e dá aura', () => {
    const s = sim();
    s.state.fighters[0].energy = 80;
    let ev = run(s, 10, (i) => [i === 0 ? BTN.S1 | BTN.S2 : 0, 0]);
    expect(ev.some((e) => e.t === 'awaken')).toBe(false);
    run(s, 60, () => [0, 0]);
    s.state.fighters[0].hp = 300;
    s.state.fighters[0].energy = 80;
    s.state.fighters[0].cooldowns = [0, 0, 0];
    ev = run(s, 80, (i) => [i === 0 ? BTN.S1 | BTN.S2 : 0, 0]);
    expect(ev.some((e) => e.t === 'awaken')).toBe(true);
    expect(s.state.fighters[0].awakened).toBeGreaterThan(0);
    expect(s.state.fighters[0].energy).toBeLessThan(40);
  });
});
