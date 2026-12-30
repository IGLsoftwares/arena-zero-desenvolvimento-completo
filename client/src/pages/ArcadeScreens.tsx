import { useEffect, useState } from 'react';
import { audio } from '../game/audio/AudioEngine';
import { AI_PROFILES, ARENA_BY_ID, ROSTER_BY_ID, arcadeRewards, applySkin, type FighterLoadout } from '@arena-zero/shared';
import { useApp } from '../app/context';
import { loadoutLabel } from '../App';
import { profile } from '../services/profile';

function rosterOf(l: FighterLoadout) { return l.kind === 'roster' ? ROSTER_BY_ID[l.id] : null; }

/** Tela "VERSUS" antes de cada luta do Arcade, com falas de rivalidade. */
export function VsScreen() {
  const { arcade, beginFight, game, go, sfx } = useApp();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!arcade) { go({ id: 'menu' }); return; }
    const st = arcade.ladder[arcade.stage];
    const opp = ROSTER_BY_ID[st.opponentId];
    const me = arcade.player;
    const meApp = me.kind === 'roster' ? applySkin(ROSTER_BY_ID[me.id].appearance, me.skin ?? 0) : me.character.appearance;
    const meCls = me.kind === 'roster' ? ROSTER_BY_ID[me.id].classId : me.character.classId;
    game.showShowcase([
      { appearance: meApp, classId: meCls, victory: rosterOf(me)?.intro },
      { appearance: opp.appearance, classId: opp.classId, victory: opp.intro },
    ], 'versus', opp.color);
    sfx('uiConfirm');
    const t = setTimeout(() => setReady(true), 900);
    return () => clearTimeout(t);
  }, [arcade, game, go, sfx]);
  if (!arcade) return null;
  const st = arcade.ladder[arcade.stage];
  const opp = ROSTER_BY_ID[st.opponentId];
  const mine = rosterOf(arcade.player);
  const start = () => beginFight({ kind: 'arcade', loadouts: [arcade.player, { kind: 'roster', id: opp.id }], arenaId: st.arenaId, difficulty: st.difficulty, sides: ['human', 'ai'] });
  const line = st.boss ? opp.quote : st.rival ? `${mine?.name ?? 'Você'}… finalmente. ${opp.quote}` : opp.quote;
  return (
    <div className="vs-screen grain" onClick={() => ready && start()}>
      <div className="side">
        <div className="kicker" style={{ color: '#fff' }}>Luta {arcade.stage + 1} de {arcade.ladder.length}</div>
        <div className="nm">{loadoutLabel(arcade.player)}</div>
        {mine && <div className="quote">“{mine.quote}”</div>}
      </div>
      <div className="vs">VS</div>
      <div className="side r">
        <div className="kicker" style={{ color: '#fff' }}>{st.boss ? 'CHEFE FINAL' : st.rival ? 'RIVAL' : opp.title}</div>
        <div className="nm">{opp.name}</div>
        <div className="quote">“{line}”</div>
        <div className="muted">{ARENA_BY_ID[st.arenaId]?.name} · {AI_PROFILES[st.difficulty].label}</div>
      </div>
      <div style={{ position: 'absolute', bottom: 24, left: 0, right: 0, textAlign: 'center' }}>
        <div className="row" style={{ justifyContent: 'center', gap: 6, marginBottom: 10 }}>
          {arcade.ladder.map((s, i) => <span key={i} style={{ width: 26, height: 6, background: i < arcade.stage ? 'var(--gold)' : i === arcade.stage ? 'var(--crimson)' : 'rgba(255,255,255,.25)' }} />)}
        </div>
        {ready && <button className="btn hot" onClick={(e) => { e.stopPropagation(); start(); }}>Lutar ›</button>}
      </div>
    </div>
  );
}

export function ResultsScreen() {
  const { result, arcade, setArcade, survival, setSurvival, go, beginFight, game, sfx, settings } = useApp();
  const [, force] = useState(0);
  useEffect(() => { if (!result) go({ id: 'menu' }); }, [result, go]);
  useEffect(() => {
    // derrota no Arcade: "continue?" se ainda houver fichas, senão "game over"
    if (!result || result.setup.kind !== 'arcade' || !arcade) return;
    const me = result.setup.sides.indexOf('human');
    if (result.state.winner === me) return;
    const t = setTimeout(() => audio.speak(arcade.continues > 0 ? 'continue' : 'game_over', arcade.continues > 0 ? 'Continuar?' : 'Fim de jogo', { enabled: settings.accessibility.announcer, mode: settings.accessibility.announcerVoice }), 600);
    return () => clearTimeout(t);
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!result) return;
    const { state, setup } = result;
    const w = state.winner === 2 ? 0 : state.winner;
    const l = setup.loadouts[w];
    const r = rosterOf(l);
    const app = l.kind === 'roster' ? applySkin(r!.appearance, l.skin ?? 0) : l.character.appearance;
    game.showShowcase([{ appearance: app, classId: r?.classId ?? (l.kind === 'custom' ? l.character.classId : 'lutador'), victory: r?.victory ?? 'victoryFist' }], 'center', r?.color);
    force((x) => x + 1);
  }, [result, game]);
  if (!result) return null;
  const { state, setup } = result;
  const me = setup.sides.indexOf('human') as 0 | 1;
  const local = setup.kind === 'versus' ? -1 : me;
  const won = local === -1 ? true : state.winner === local;
  const draw = state.winner === 2;
  const title = draw ? 'EMPATE' : local === -1 ? `${loadoutLabel(setup.loadouts[state.winner])} VENCE` : won ? 'VITÓRIA' : 'DERROTA';
  const f = state.fighters[me < 0 ? 0 : me];

  const next = () => {
    sfx('uiConfirm');
    if (setup.kind === 'arcade' && arcade) {
      if (won) { setArcade({ ...arcade, stage: arcade.stage + 1 }); go({ id: 'vs' }); }
      else if (arcade.continues > 0) { setArcade({ ...arcade, continues: arcade.continues - 1 }); go({ id: 'vs' }); }
      return;
    }
    beginFight(setup);
  };
  const toMenu = () => {
    sfx('uiBack');
    if (setup.kind === 'arcade' && arcade && !won) void profile.reportArcade(arcade.player.kind === 'roster' ? arcade.player.id : 'custom', arcade.difficulty, false, arcade.score, arcade.stage);
    setArcade(null);
    setSurvival(null);
    go({ id: setup.kind === 'online' ? 'online' : 'menu' });
  };

  return (
    <div className="screen screen-dim">
      <div className="giant-zero">{won ? 'W' : 'L'}</div>
      <div className="col" style={{ width: 'min(460px, 46vw)', height: '100%', justifyContent: 'center' }}>
        <div className="kicker">{setup.kind === 'arcade' ? `Arcade · luta ${(arcade?.stage ?? 0) + 1}` : setup.kind === 'survival' ? 'Sobrevivência' : setup.kind === 'online' ? 'Online' : 'Resultado'}</div>
        <h1 className="title" style={{ fontSize: 'clamp(34px, 9vh, 80px)', color: won ? 'var(--gold)' : 'var(--crimson)' }}>{title}</h1>
        {result.onlineReason && result.onlineReason !== 'normal' && <p className="muted">{result.onlineReason === 'forfeit' ? 'Vitória por desistência' : result.onlineReason === 'disconnect' ? 'Vitória por W.O. (desconexão)' : 'Partida encerrada'}</p>}
        <div className="panel panel-pad col">
          {setup.kind === 'survival'
            ? <div className="score-row"><span>Adversários derrotados</span><b>{survival?.wins ?? result.scoreTotal ?? 0}</b></div>
            : result.breakdown?.filter(([, v]) => v > 0).map(([k, v]) => <div key={k} className="score-row"><span>{k}</span><b>{v.toLocaleString('pt-BR')}</b></div>)}
          {result.scoreTotal !== undefined && setup.kind === 'arcade' && <div className="score-row"><span>Pontuação total</span><b style={{ color: 'var(--gold)' }}>{result.scoreTotal.toLocaleString('pt-BR')}</b></div>}
          <div className="score-row"><span>Combo máximo</span><b>{f.stats.maxCombo}</b></div>
          <div className="score-row"><span>Dano causado</span><b>{f.stats.damageDealt}</b></div>
          <div className="score-row"><span>Parries · Contra-ataques</span><b>{f.stats.parries} · {f.stats.counterHits}</b></div>
          {result.xp > 0 && <div className="score-row"><span>Experiência</span><b style={{ color: 'var(--cyan)' }}>+{result.xp} XP</b></div>}
          {result.ratingChange !== undefined && <div className="score-row"><span>Classificação</span><b className={result.ratingChange >= 0 ? 'win' : 'loss'}>{result.ratingChange >= 0 ? '+' : ''}{result.ratingChange}</b></div>}
        </div>
        <div className="row wrap">
          {setup.kind === 'arcade'
            ? (won ? <button className="btn hot" onClick={next}>Próxima luta ›</button> : arcade && arcade.continues > 0 ? <button className="btn hot" onClick={next}>Continuar ({arcade.continues})</button> : null)
            : setup.kind !== 'online' && setup.kind !== 'survival' ? <button className="btn hot" onClick={next}>Revanche</button> : null}
          {setup.kind !== 'arcade' && setup.kind !== 'online' && <button className="btn ghost" onClick={() => go({ id: 'select', mode: setup.kind === 'cpu' ? 'versus' : (setup.kind as 'versus') })}>Trocar lutador</button>}
          <button className="btn ghost" onClick={toMenu}>{setup.kind === 'online' ? 'Voltar ao lobby' : 'Menu principal'}</button>
        </div>
      </div>
    </div>
  );
}

export function EndingScreen() {
  const { arcade, setArcade, go, game } = useApp();
  useEffect(() => {
    if (!arcade) { go({ id: 'menu' }); return; }
    const r = rosterOf(arcade.player);
    const app = arcade.player.kind === 'roster' ? applySkin(r!.appearance, arcade.player.skin ?? 0) : arcade.player.character.appearance;
    game.showShowcase([{ appearance: app, classId: r?.classId ?? (arcade.player.kind === 'custom' ? arcade.player.character.classId : 'lutador'), victory: r?.victory ?? 'victoryFist' }], 'center', r?.color ?? '#ffd36b');
  }, [arcade, game, go]);
  if (!arcade) return null;
  const r = rosterOf(arcade.player);
  const reward = arcadeRewards(true, arcade.difficulty, arcade.score);
  return (
    <div className="screen screen-dim grain">
      <div className="giant-zero">0</div>
      <div className="col" style={{ width: 'min(560px, 52vw)', height: '100%', justifyContent: 'center' }}>
        <div className="kicker">Final · {AI_PROFILES[arcade.difficulty].label}</div>
        <h1 className="title" style={{ fontSize: 'clamp(30px, 8vh, 70px)' }}>{loadoutLabel(arcade.player)}</h1>
        <p style={{ lineHeight: 1.6, fontSize: '1.05em' }}>{r?.ending ?? 'Um novo nome ecoa pela Arena Zero. O seu. A lenda está só começando.'}</p>
        <div className="panel panel-pad col">
          <div className="score-row"><span>Pontuação final</span><b style={{ color: 'var(--gold)' }}>{arcade.score.toLocaleString('pt-BR')}</b></div>
          <div className="score-row"><span>Recompensa</span><b>+{reward.xp} XP · +{reward.credits} moedas</b></div>
          <div className="score-row"><span>Desbloqueado</span><b>Nullis · cor Lendária</b></div>
        </div>
        <div className="row"><button className="btn hot" onClick={() => { setArcade(null); go({ id: 'menu' }); }}>Voltar ao menu</button></div>
      </div>
    </div>
  );
}
