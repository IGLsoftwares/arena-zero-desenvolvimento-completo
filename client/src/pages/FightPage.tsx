import { useCallback, useEffect, useRef, useState } from 'react';
import { AI_PROFILES, ROSTER, scoreFight, type Difficulty, type MatchEnd, type SimState, arcadeRewards } from '@arena-zero/shared';
import { useApp } from '../app/context';
import { Hud } from '../components/Hud';
import { TouchControls } from '../components/TouchControls';
import { Seg, Toggle } from '../components/ui';
import { BUTTON_LABELS } from '../game/controls/InputManager';
import type { DummyMode } from '../game/match/MatchController';
import { LocalMatch } from '../game/match/MatchController';
import type { OnlineMatch } from '../game/match/OnlineMatch';
import { net } from '../game/multiplayer/NetClient';
import { profile } from '../services/profile';
import { DIFFS } from './SelectScreen';

const DUMMY: { id: DummyMode; label: string }[] = [
  { id: 'parado', label: 'Parado' }, { id: 'defender', label: 'Defende em pé' }, { id: 'defender_agachado', label: 'Defende agachado' },
  { id: 'aleatorio', label: 'Defesa aleatória' }, { id: 'pular', label: 'Pula' }, { id: 'andar', label: 'Anda' },
  { id: 'cpu', label: 'CPU' }, { id: 'gravacao', label: 'Reproduz gravação' },
];

export function FightPage({ match, onExit }: { match: LocalMatch | OnlineMatch; onExit: () => void }) {
  const app = useApp();
  const { game, settings, setup, go, sfx, setResult, arcade, setArcade, survival, setSurvival, beginFight, toast } = app;
  const [paused, setPaused] = useState(false);
  const [moveList, setMoveList] = useState(false);
  const [disconnect, setDisconnect] = useState<number | null>(null);
  const [, force] = useState(0);
  const done = useRef(false);
  const touch = game.engine.device.mobile || matchMedia('(pointer: coarse)').matches;
  const training = match instanceof LocalMatch ? match.training : null;

  const finish = useCallback((simState: SimState, onlineEnd?: MatchEnd) => {
    if (done.current || !setup) return;
    done.current = true;
    // no online, quem decide o vencedor é o servidor (inclui desistência e W.O.)
    const state = onlineEnd ? { ...simState, winner: onlineEnd.winner } : simState;
    const me = (match.localIdx < 0 ? 0 : match.localIdx) as 0 | 1;
    const diff: Difficulty = setup.difficulty;
    const won = state.winner === me;
    const sc = scoreFight(state, me, diff);
    const xp = setup.kind === 'versus' ? 0 : profile.recordFight(state, me, setup.loadouts, setup.kind, setup.kind === 'online' ? undefined : diff, sc.total);
    const breakdown: [string, number][] = [['Vitória', sc.victory], ['Tempo', sc.time], ['Vida', sc.health], ['Bônus de combo', sc.combo], ['Técnica', sc.technique], ['Perfeito', sc.perfect], ['Bônus de dificuldade', sc.difficulty]];
    setTimeout(() => {
      game.stopFight();
      onExit();
      if (setup.kind === 'arcade' && arcade) {
        const total = arcade.score + sc.total;
        setArcade({ ...arcade, score: won ? total : arcade.score, lastScore: sc.total });
        setResult({ state, setup, xp, scoreTotal: total, breakdown });
        if (won && arcade.stage >= arcade.ladder.length - 1) {
          // com conta, o servidor credita a recompensa (reportArcade); offline, credita localmente
          profile.arcadeCleared(setup.loadouts[0].kind === 'roster' ? setup.loadouts[0].id : 'custom', arcadeRewards(true, arcade.difficulty, total));
          void profile.reportArcade(setup.loadouts[0].kind === 'roster' ? setup.loadouts[0].id : 'custom', arcade.difficulty, true, total, 6);
          go({ id: 'ending' });
        } else go({ id: 'results' });
        return;
      }
      if (setup.kind === 'survival' && survival) {
        if (won) {
          const f = state.fighters[0];
          const hp = Math.min(1, f.hp / f.maxHp + 0.2);
          const next = { ...survival, wins: survival.wins + 1, hp };
          setSurvival(next);
          const pool = ROSTER.filter((r) => !r.boss);
          const o = pool[Math.floor(Math.random() * pool.length)];
          const lvl = DIFFS[Math.min(DIFFS.length - 1, DIFFS.indexOf(survival.difficulty) + Math.floor(next.wins / 3))];
          toast(`Vitória ${next.wins}! Vida recuperada: ${Math.round(hp * 100)}%`);
          beginFight({ ...setup, loadouts: [setup.loadouts[0], { kind: 'roster', id: o.id }], arenaId: o.homeArena, difficulty: lvl });
          done.current = false;
          return;
        }
        setResult({ state, setup, xp, scoreTotal: survival.wins });
        go({ id: 'results' });
        return;
      }
      setResult({ state, setup, xp, breakdown: setup.kind === 'versus' ? undefined : breakdown, onlineReason: onlineEnd?.reason, ratingChange: onlineEnd?.ratingChange?.[me] });
      go({ id: 'results' });
    }, setup.kind === 'online' ? 600 : 300);
  }, [setup, match, game, onExit, arcade, setArcade, setResult, go, survival, setSurvival, beginFight, toast]);

  useEffect(() => {
    const scene = game.startFight(match, { onMatchOver: (s) => { if (setup?.kind !== 'online') finish(s); } });
    void scene;
    game.input.onPause = () => setPaused((p) => !p);
    const offs: (() => void)[] = [];
    if (setup?.kind === 'online') {
      offs.push(net.on('matchEnd', (e) => finish(match.state, e)));
      offs.push(net.on('paused', (p) => setDisconnect(p.deadline)));
      offs.push(net.on('resumed', () => setDisconnect(null)));
    }
    return () => { game.input.onPause = null; offs.forEach((o) => o()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // pausa local (o online não pausa a simulação do servidor)
    if (match instanceof LocalMatch) match.paused = paused;
    game.input.enabled = !paused;
  }, [paused, match, game]);

  const quit = () => {
    sfx('uiBack');
    if (setup?.kind === 'online') (match as OnlineMatch).forfeit();
    game.stopFight();
    onExit();
    setArcade(null);
    setSurvival(null);
    go({ id: setup?.kind === 'online' ? 'online' : 'menu' });
  };

  const restart = () => {
    if (!setup) return;
    sfx('uiConfirm');
    game.stopFight();
    onExit();
    done.current = false;
    beginFight(setup);
  };

  const setT = (patch: Parameters<LocalMatch['setTraining']>[0]) => {
    if (match instanceof LocalMatch) { match.setTraining(patch); game.currentFight && (game.currentFight.showHitboxes = !!match.training?.showHitboxes); force((x) => x + 1); }
  };

  return (
    <div className="screen" style={{ padding: 0 }}>
      <Hud bus={game.hud} onPause={() => setPaused(true)} />
      {touch && !paused && <TouchControls input={game.input} bus={game.hud} scale={settings.controls.touchScale} opacity={settings.controls.touchOpacity} localIdx={match.localIdx} />}
      {disconnect && (
        <div className="overlay" style={{ background: 'rgba(0,0,0,.6)' }}>
          <div className="panel panel-pad modal col">
            <div className="kicker">Conexão</div>
            <h2 className="title">Adversário desconectado</h2>
            <p className="muted">Aguardando reconexão por até {Math.max(0, Math.round((disconnect - Date.now()) / 1000))}s. Se ele não voltar, a vitória é sua por W.O.</p>
          </div>
        </div>
      )}
      {paused && (
        <div className="overlay">
          <div className="panel panel-pad modal col scroll">
            <div className="kicker">{setup?.kind === 'online' ? 'Menu (a partida continua online)' : 'Pausa'}</div>
            <h2 className="title">{moveList ? 'Lista de golpes' : 'Partida pausada'}</h2>
            {moveList ? <MoveList match={match} /> : (
              <>
                <div className="row wrap">
                  <button className="btn hot" onClick={() => { sfx('uiClick'); setPaused(false); }}>Continuar</button>
                  {setup?.kind !== 'online' && <button className="btn ghost" onClick={restart}>Reiniciar</button>}
                  <button className="btn ghost" onClick={() => setMoveList(true)}>Golpes</button>
                  <button className="btn ghost" onClick={quit}>{setup?.kind === 'online' ? 'Desistir' : 'Sair'}</button>
                </div>
                {training && match instanceof LocalMatch && (
                  <div className="col" style={{ marginTop: 10 }}>
                    <div className="kicker">Boneco de treinamento</div>
                    <Seg options={DUMMY} value={training.dummy} onChange={(v) => setT({ dummy: v })} />
                    {training.dummy === 'cpu' && <Seg options={DIFFS.map((d) => ({ id: d, label: AI_PROFILES[d].label }))} value={training.cpuLevel} onChange={(v) => setT({ cpuLevel: v })} />}
                    <div className="row wrap">
                      <button className="btn small" onClick={() => { const st = match.toggleRecording(); toast(st === 'gravando' ? 'Gravando seus comandos (até 20 s)…' : 'Gravação pronta: escolha "Reproduz gravação"'); force((x) => x + 1); }}>{match.recording ? 'Parar gravação' : 'Gravar comandos'}</button>
                      <button className="btn small ghost" onClick={() => { match.reset(); setPaused(false); }}>Reposicionar</button>
                    </div>
                    <Toggle label="Vida infinita" value={training.infiniteHp} onChange={(v) => setT({ infiniteHp: v })} />
                    <Toggle label="Energia infinita" value={training.infiniteEnergy} onChange={(v) => setT({ infiniteEnergy: v })} />
                    <Toggle label="Mostrar hitboxes" value={training.showHitboxes} onChange={(v) => setT({ showHitboxes: v })} hint="Vermelho: ataque · Azul: área vulnerável" />
                  </div>
                )}
              </>
            )}
            {moveList && <button className="btn ghost small" onClick={() => setMoveList(false)}>‹ Voltar</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function MoveList({ match }: { match: LocalMatch | OnlineMatch }) {
  const idx = match.localIdx < 0 ? 0 : match.localIdx;
  const def = match.defs[idx];
  const rows: [string, string][] = [
    [`${BUTTON_LABELS.LIGHT} ×3`, 'Corrente de socos (fraco → médio → forte)'],
    ['Frente + Leve', def.moves[def.slots.FL!]?.name ?? ''],
    ['Pesado', def.moves[def.slots.H!]?.name ?? ''],
    ['Trás + Pesado', `${def.moves[def.slots.BH!]?.name ?? ''} (lança; aperte Pular no acerto)`],
    ['Frente + Pesado', `${def.moves[def.slots.FH!]?.name ?? ''} (alto: defenda em pé)`],
    ['Segurar Pesado', 'Golpe carregado (quebra guarda)'],
    ['Agachado + Leve / Pesado', `${def.moves[def.slots.CL!]?.name} / ${def.moves[def.slots.CH!]?.name}`],
    ['No ar: Leve / Pesado', `${def.moves[def.slots.AL!]?.name} / ${def.moves[def.slots.AH!]?.name}`],
    ['Defesa + Leve', 'Agarrão (no ar: agarrão aéreo). Segure trás para arremessar para trás'],
    ['Esquiva (+ direção)', 'Recuo, esquiva lateral ou rolamento para frente'],
    ['Esquiva durante bloqueio', 'Contra de guarda (25 de energia)'],
    ['Esp. 1 + Esp. 2', 'Despertar (vida ≤ 50%, 50 de energia)'],
    ...(['S1', 'S2', 'S3'] as const).map((s, i) => [`Especial ${i + 1}`, `${def.moves[def.slots[s]!]?.name} (${def.moves[def.slots[s]!]?.energyCost ?? 0} energia)`] as [string, string]),
    ['Supremo', `${def.moves[def.slots.ULT!]?.name} (energia cheia)`],
  ];
  return <div className="col">{rows.map(([k, v]) => <div key={k} className="move-row"><span className="k">{k}</span><span>{v}</span></div>)}</div>;
}
